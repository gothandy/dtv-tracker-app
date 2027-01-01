/**
 * Taxonomy Client
 *
 * Handles all SharePoint Managed Metadata (term store) operations via Microsoft Graph API.
 * Depends on SharePointClient for authentication and base Graph API access.
 */

import { sharePoint, siteSlotName } from '../config';
import { httpClient, TermStoreError } from './http-client';
import { SharePointClient, sharePointClient } from './sharepoint-client';

// Term set trees must not be flushed by data writes (which call clearCache()).
// This cache lives outside NodeCache entirely. 1-hour TTL is appropriate — term store
// structure is schema, not data; it never changes during normal app operation.
// Explicit cache clears (admin refresh) should call taxonomyClient.clearTreeCache().
const TREE_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const treeCache = new Map<string, { tree: any[]; fetchedAt: number }>();

export class TaxonomyClient {
  private sp: SharePointClient;
  private nextComparison = 0;
  private comparison?: Promise<{ url: string; terms: any[] } | undefined>;
  // Caches the hidden companion field name for each taxonomy column (never changes after creation)
  private hiddenFieldCache = new Map<string, string>();

  constructor(sp: SharePointClient) {
    this.sp = sp;
  }

  clearTreeCache(): void {
    treeCache.clear();
    console.log('[Cache] Cleared taxonomy term tree cache');
  }

  /**
   * Fetch a term set tree from the SharePoint Term Store.
   *
   * Graph API beta term store quirks discovered via test/test-taxonomy.js:
   * - $expand=children is silently ignored on /children endpoints
   * - Children must be fetched individually via /sets/{setId}/terms/{termId}/children
   *
   * We fetch root terms, then recursively fetch children for each term in parallel.
   * The tree is cached for 1 hour in a module-level cache that is not flushed by data
   * writes — term store structure never changes during normal app operation.
   */
  async getTermSetTree(termSetId: string): Promise<{ label: string; id: string; children?: any[] }[]> {
    const entry = treeCache.get(termSetId);
    if (entry && Date.now() - entry.fetchedAt < TREE_CACHE_TTL_MS) {
      console.log(`[Cache] Hit: termset-${termSetId}`);
      return entry.tree;
    }

    const token = await this.sp.getAccessToken();
    let setUrl = `https://graph.microsoft.com/beta/termStore/sets/${termSetId}`;
    const headers = { Authorization: `Bearer ${token}` };
    let rootTerms: any[];
    try {
      const response = await httpClient.get(setUrl + '/children', { headers });
      rootTerms = response.data.value || [];
    } catch (error) {
      // Temporary #336 comparison. Never use another site's ID or change production's lookup.
      if (!(error instanceof TermStoreError) || error.detail.status !== 404 ||
          siteSlotName() !== 'Preview3' || termSetId !== sharePoint.site.tagsTermSetId) throw error;
      if (!this.comparison && Date.now() >= this.nextComparison) {
        this.nextComparison = Date.now() + 60_000;
        this.comparison = this.comparePreviewRoots(termSetId, token)
          .finally(() => { this.comparison = undefined; });
      }
      const match = await this.comparison;
      if (!match) throw error;
      this.nextComparison = 0;
      setUrl = match.url;
      rootTerms = match.terms;
    }
    console.log(`[TermSet] ${rootTerms.length} root terms, fetching full tree...`);

    const tree = await this.fetchTermChildren(setUrl, rootTerms, token);
    treeCache.set(termSetId, { tree, fetchedAt: Date.now() });
    return tree;
  }

  private async comparePreviewRoots(termSetId: string, token: string) {
    const siteId = await this.sp.getSiteId();
    const headers = { Authorization: `Bearer ${token}` };
    const results = await Promise.all(['v1.0', 'beta'].map(async version => {
      const url = `https://graph.microsoft.com/${version}/sites/${siteId}/termStore/sets/${termSetId}`;
      try {
        const response = await httpClient.get(url + '/children', { headers, timeout: 8000, maxRedirects: 0 });
        const terms = response.data?.value;
        return { url, terms: Array.isArray(terms) ? terms : [], summary: { version, status: response.status } };
      } catch (failure) {
        const detail = failure instanceof TermStoreError ? failure.detail : undefined;
        return { url, terms: [], summary: { version, status: detail?.status ?? 'failed', code: detail?.code } };
      }
    }));
    console.log('[TermSet] Preview3 comparison', JSON.stringify({
      original: 404, site: results.map(({ summary, terms }) => ({ ...summary, roots: terms.length })),
    }));
    return results.find(result => result.terms.length > 0);
  }

  private async fetchTermChildren(
    setUrl: string,
    terms: any[],
    token: string
  ): Promise<{ label: string; id: string; children?: any[] }[]> {
    return Promise.all(terms.map(async (term: any) => {
      const defaultLabel = (term.labels || []).find((l: any) => l.isDefault) ?? term.labels?.[0];
      const label: string = defaultLabel?.name ?? 'Unknown';
      const node: { label: string; id: string; children?: any[] } = { label, id: term.id };

      const childUrl = `${setUrl}/terms/${term.id}/children`;
      const childResponse = await httpClient.get(childUrl, { headers: { 'Authorization': `Bearer ${token}` } });
      const children = childResponse.data.value || [];

      if (children.length > 0) {
        node.children = await this.fetchTermChildren(setUrl, children, token);
      }

      return node;
    }));
  }

  /**
   * Discover the Graph API field name of the hidden note field that backs a Managed Metadata column.
   *
   * Every taxonomy (Managed Metadata) column has a hidden companion field (displayName: "{FieldName}_0")
   * whose Graph API `name` is a GUID-like string (e.g. "g66e7e4fecb04f258f5225e97aa70a86").
   * Writing to this hidden field via the normal Graph API /fields PATCH is how you update MM values.
   *
   * Cached in memory — the hidden field name never changes after column creation.
   */
  private async getTaxonomyHiddenFieldName(listGuid: string, fieldDisplayName: string): Promise<string> {
    const cacheKey = `tax-hidden:${listGuid}:${fieldDisplayName}`;
    const cached = this.hiddenFieldCache.get(cacheKey);
    if (cached) return cached;

    const token = await this.sp.getAccessToken();
    const siteId = await this.sp.getSiteId();
    const url = `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listGuid}/columns?expand=hidden`;
    const response = await httpClient.get(url, { headers: { Authorization: `Bearer ${token}` } });
    const cols: any[] = response.data.value || [];

    // The hidden note field for a column named "Metadata" has displayName "Metadata_0"
    const hiddenCol = cols.find(c => c.hidden && c.displayName === `${fieldDisplayName}_0`);
    if (!hiddenCol) {
      throw new Error(`Cannot find hidden note field for taxonomy column '${fieldDisplayName}' — is it a Managed Metadata column?`);
    }

    console.log(`[Taxonomy] Hidden field for '${fieldDisplayName}': name="${hiddenCol.name}" (displayName="${hiddenCol.displayName}")`);
    this.hiddenFieldCache.set(cacheKey, hiddenCol.name);
    return hiddenCol.name;
  }

  /**
   * Update a Managed Metadata (taxonomy) column on a SharePoint list item via Graph API.
   *
   * The Graph API /fields PATCH rejects all direct writes to taxonomy fields.
   * The workaround: write to the hidden companion field (displayName "{FieldName}_0") using
   * the SharePoint taxonomy string format "-1;#Label1|TermGuid1;-1;#Label2|TermGuid2".
   * This updates the MM column natively — no SharePoint REST or extra permissions needed.
   */
  async updateManagedMetadataField(
    listGuid: string,
    itemId: number,
    fieldDisplayName: string,
    tags: Array<{ label: string; termGuid: string }>
  ): Promise<void> {
    const hiddenFieldName = await this.getTaxonomyHiddenFieldName(listGuid, fieldDisplayName);
    const token = await this.sp.getAccessToken();
    const siteId = await this.sp.getSiteId();
    const url = `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listGuid}/items/${itemId}/fields`;

    // Format: "-1;#Label|TermGuid" per term, joined with ";" for multi-value; empty string to clear
    const noteValue = tags.map(t => `-1;#${t.label}|${t.termGuid}`).join(';');

    try {
      await httpClient.patch(url, { [hiddenFieldName]: noteValue }, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      });
      this.sp.clearCache();
    } catch (error: any) {
      console.error(`Error updating taxonomy field '${fieldDisplayName}' on item ${itemId}:`, error.message);
      throw error;
    }
  }
}

export const taxonomyClient = new TaxonomyClient(sharePointClient);
