/**
 * Records Repository
 *
 * Fetches Records from SharePoint, each with the State its lookup points at attached (Records v2,
 * #322), so the rest of the app reads a Record's Type and State through records.ts, never a column.
 */

import { SharePointRecord } from '../../../types/sharepoint';
import { recordsForProfile } from '../records';
import { sharePointClient, CACHE_TTL } from '../sharepoint-client';
import { sharePoint } from '../../config';
import { RECORD_NOTES, RECORD_STATE_LOOKUP } from '../field-names';
import { statesRepository } from './states-repository';
import { safeParseLookupId } from '../data-layer';

export type RecordFields = Pick<SharePointRecord, 'StateLookupId' | 'Date' | 'Start' | 'End' | 'Subtype' | 'Notes'>;

class RecordsRepository {
  private get listGuid(): string { return sharePoint.lists.records; }

  private get selectFields(): string {
    return `ID,Title,Profile,ProfileLookupId,${RECORD_STATE_LOOKUP},Date,Start,End,Subtype,${RECORD_NOTES},Created,Modified`;
  }

  // Keep the original Date instant on read. Manual forms may submit a UK
  // calendar day, which the write helper converts to local midnight.
  private readonly dateOnlyFields = ['Start', 'End'];
  private readonly writeDateFields = ['Date', ...this.dateOnlyFields];

  /** Every Record, with its State attached (States are cached separately, so an edit there shows soon). */
  async getAll(): Promise<SharePointRecord[]> {
    const [records, states] = await Promise.all([this.getRaw(), statesRepository.getStates()]);
    const byId = new Map(states.map(s => [s.id, s]));
    return records.map(r => {
      const stateId = safeParseLookupId(r.StateLookupId as unknown as string);
      return { ...r, State: stateId !== undefined ? byId.get(stateId) : undefined };
    });
  }

  private async getRaw(): Promise<SharePointRecord[]> {
    const cacheKey = 'records';
    const cached = sharePointClient.cache.get(cacheKey);
    if (cached) {
      console.log(`[Cache] Hit: ${cacheKey}`);
      return cached as SharePointRecord[];
    }

    console.log(`[Cache] Miss: ${cacheKey} - fetching from SharePoint`);
    const data = await sharePointClient.getListItems(
      this.listGuid,
      this.selectFields,
      null,
      null,
      this.dateOnlyFields
    );
    sharePointClient.cache.set(cacheKey, data, CACHE_TTL.records);
    return data as SharePointRecord[];
  }

  async getByProfile(profileId: number): Promise<SharePointRecord[]> {
    const all = await this.getAll();
    return recordsForProfile(all, profileId);
  }

  async create(fields: RecordFields & { ProfileLookupId: number; StateLookupId: number; Date: string }): Promise<number> {
    const id = await sharePointClient.createListItem(this.listGuid, fields, this.writeDateFields);
    sharePointClient.clearCacheKey('records');
    return id;
  }

  async update(itemId: number, fields: RecordFields): Promise<void> {
    // Graph clears a date column with null. An omitted field must remain untouched.
    const patch: Record<string, unknown> = { ...fields };
    for (const key of this.dateOnlyFields) {
      if (patch[key] === '') patch[key] = null;
    }
    await sharePointClient.updateListItem(this.listGuid, itemId, patch, this.writeDateFields);
    sharePointClient.clearCacheKey('records');
  }

  async delete(itemId: number): Promise<void> {
    await sharePointClient.deleteListItem(this.listGuid, itemId);
    sharePointClient.clearCacheKey('records');
  }
}

export const recordsRepository = new RecordsRepository();
