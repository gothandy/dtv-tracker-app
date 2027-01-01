import { format, inspect } from 'node:util';
import { AxiosError, type AxiosAdapter } from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, logRequestFailure } from './http-client';
import { ENTRA_SECRET_UPDATE_MESSAGE } from './entra-auth-errors';
import { sharePoint } from '../config';
import { SharePointClient } from './sharepoint-client';
import { TaxonomyClient } from './taxonomy-client';

const originalAdapter = httpClient.defaults.adapter;
const requestId = '01234567-89ab-cdef-0123-456789abcdef';
const marker = 'SENSITIVE_FIXTURE';
const site = `dtvolunteers.sharepoint.com,${requestId},${requestId}`;
const root = `https://graph.microsoft.com/v1.0/sites/${site}/termStore/sets/${requestId}/children`;

afterEach(() => {
  httpClient.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function failure(status: number, data: unknown): AxiosAdapter {
  return async config => {
    const request = { rawHeader: marker };
    const response = { status, statusText: marker, data, config, request,
      headers: { 'request-id': requestId, 'retry-after': '12', 'set-cookie': [marker] } };
    throw new AxiosError(marker, 'ERR_BAD_REQUEST', config, request, response);
  };
}

function checkSafe(error: unknown) {
  expect(error).toBeInstanceOf(Error);
  expect(format(error) + inspect(error, { depth: null, showHidden: true }) + JSON.stringify(error))
    .not.toContain(marker);
}

describe('HTTP failure handling', () => {
  it('logs the Term Store failure in one line without exposing the request or the diagnostic to API users', async () => {
    vi.stubEnv('TRACKER_SHAREPOINT_SITE_URL', 'https://dtvolunteers.sharepoint.com/sites/tracker');
    const sp = new SharePointClient();
    vi.spyOn(sp, 'getAccessToken').mockResolvedValue(marker);
    vi.spyOn(sp, 'getSiteId').mockResolvedValue(site);
    const client = new TaxonomyClient(sp);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    httpClient.defaults.adapter = failure(404, { error: { code: 'itemNotFound', message: 'Term set not found.', details: marker } });
    const result = await client.getTermSetTree(sharePoint.site.tagsTermSetId).catch(e => e);
    expect(sp.getAccessToken).toHaveBeenCalledOnce();
    checkSafe(result);
    expect(result.message).toBe('Request failed with status code 404');
    logRequestFailure('Error fetching tag taxonomy:', result);
    expect(log).toHaveBeenCalledOnce();
    expect(format(...log.mock.calls[0])).not.toMatch(/[\r\n]|SENSITIVE_FIXTURE|Authorization|config/);
    expect(JSON.parse(log.mock.calls[0][1])).toEqual({
      operation: 'roots', status: 404, code: 'itemNotFound', message: 'Term set not found.', requestId,
    });
  });

  it.each(['tracker', 'tracker-preview3'])('reads the complete tree through the configured %s site and caches it', async name => {
    vi.stubEnv('TRACKER_SHAREPOINT_SITE_URL', 'https://dtvolunteers.sharepoint.com/sites/' + name);
    const sp = new SharePointClient();
    const siteId = name === 'tracker' ? site : site.replace(requestId, '11111111-2222-3333-4444-555555555555');
    vi.spyOn(sp, 'getAccessToken').mockResolvedValue(marker);
    vi.spyOn(sp, 'getSiteId').mockResolvedValue(siteId);
    const client = new TaxonomyClient(sp);
    const base = `https://graph.microsoft.com/v1.0/sites/${siteId}/termStore/sets/${sharePoint.site.tagsTermSetId}`;
    const child = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const urls: string[] = [];
    httpClient.defaults.adapter = async config => {
      urls.push(config.url!);
      const value = urls.length === 1 ? [{ id: requestId, labels: [{ name: 'DH' }] }]
        : urls.length === 2 ? [{ id: child, labels: [{ name: 'Cougar' }] }] : [];
      return { status: 200, data: { value }, config, headers: {}, statusText: 'OK' };
    };
    try {
      const tree = await client.getTermSetTree(sharePoint.site.tagsTermSetId);
      expect(tree).toEqual([{ id: requestId, label: 'DH', children: [{ id: child, label: 'Cougar' }] }]);
      await client.getTermSetTree(sharePoint.site.tagsTermSetId);
      expect(urls).toEqual([base + '/children', base + '/terms/' + requestId + '/children', base + '/terms/' + child + '/children']);
      expect(sp.getSiteId).toHaveBeenCalledOnce();
    } finally {
      client.clearTreeCache();
    }
  });

  it.each(['Bearer ' + marker, 'https://test.invalid/?sig=' + marker, 'Bad\n' + marker, 'client_secret=' + marker])(
    'omits suspicious Graph messages on child lookups (%#)', async message => {
      const url = root.replace('/children', '/terms/' + requestId + '/children');
      const error = await httpClient.get(url, { adapter: failure(403, { error: { message } }) }).catch(e => e);
      checkSafe(error);
      expect(JSON.parse(error.diagnostic)).toMatchObject({ operation: 'children', message: '[omitted]' });
    });

  it.each([401, 403, 404, 429])('preserves status %i and numeric retry delay without retaining signed links or bodies', async status => {
    const error = await httpClient.get('https://example.invalid/?sig=' + marker, {
      headers: { Authorization: 'Bearer ' + marker }, adapter: failure(status, { error: { message: marker } }),
    }).catch(e => e);
    checkSafe(error);
    expect(error.response).toEqual({ status, headers: { 'retry-after': '12' } });
  });

  it('maps Entra errors without retaining the client secret', async () => {
    vi.stubEnv('TRACKER_ENTRA_CLIENT_ID', 'sample');
    vi.stubEnv('TRACKER_ENTRA_CLIENT_SECRET', marker);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    httpClient.defaults.adapter = failure(401, { error_description: 'AADSTS7000215 ' + marker });
    const error = await new SharePointClient().getAccessToken().catch(e => e);
    checkSafe(error);
    expect(error.message).toBe(ENTRA_SECRET_UPDATE_MESSAGE);
    expect(inspect(log.mock.calls)).not.toContain(marker);
  });

  it('drops network errors including the original cause', async () => {
    const error = await httpClient.get(root, { adapter: async config => {
      throw AxiosError.from(new Error(marker), 'ECONNRESET', config, { token: marker });
    } }).catch(e => e);
    checkSafe(error);
    expect(error.message).toBe('HTTP request failed');
  });
});
