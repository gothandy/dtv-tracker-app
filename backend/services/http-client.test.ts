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
const root = 'https://graph.microsoft.com/beta/termStore/sets/' + requestId + '/children';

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

  it.each(['v1.0', 'beta', 'neither'])('compares Preview3 reads safely when %s can see Location', async available => {
    vi.stubEnv('TRACKER_SHAREPOINT_SITE_URL', 'https://dtvolunteers.sharepoint.com/sites/tracker-preview3');
    const sp = new SharePointClient();
    const site = `dtvolunteers.sharepoint.com,${requestId},${requestId}`;
    vi.spyOn(sp, 'getAccessToken').mockResolvedValue(marker);
    vi.spyOn(sp, 'getSiteId').mockResolvedValue(site);
    const client = new TaxonomyClient(sp);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const id = sharePoint.site.tagsTermSetId;
    const urls: string[] = [];
    const missing = failure(404, { error: { code: 'itemNotFound', message: 'Bearer ' + marker } });
    httpClient.defaults.adapter = async config => {
      const url = config.url!;
      urls.push(url);
      if (!url.includes('/sites/')) return missing(config);
      if (available === 'neither' || (available === 'beta' && url.includes('/v1.0/'))) {
        return failure(403, { error: { code: 'accessDenied', message: marker } })(config);
      }
      const value = url.includes('/terms/') ? [] : [{ id: requestId, labels: [{ name: 'DH' }] }];
      return { status: 200, data: { value }, config, headers: {}, statusText: marker };
    };
    const base = (version: string) => `https://graph.microsoft.com/${version}/sites/${site}/termStore/sets/${id}`;
    try {
      if (available === 'neither') {
        await expect(client.getTermSetTree(id)).rejects.toThrow('status code 404');
        await expect(client.getTermSetTree(id)).rejects.toThrow('status code 404');
        expect(urls.filter(u => u.includes('/sites/'))).toHaveLength(2);
        expect(inspect(log.mock.calls)).toContain('accessDenied');
      } else {
        expect(await client.getTermSetTree(id)).toEqual([{ id: requestId, label: 'DH' }]);
        await client.getTermSetTree(id);
        expect(urls).toEqual([root.replace(requestId, id), base('v1.0') + '/children',
          base('beta') + '/children', base(available) + '/terms/' + requestId + '/children']);
        expect(sp.getAccessToken).toHaveBeenCalledOnce();
      }
      expect(sp.getSiteId).toHaveBeenCalledOnce();
      expect(log.mock.calls[0][0]).toContain('Preview3 comparison');
      expect(inspect(log.mock.calls)).not.toMatch(/SENSITIVE_FIXTURE|Authorization|config|sharepoint\.com/);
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
