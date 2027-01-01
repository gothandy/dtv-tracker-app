import axios from 'axios';
import { mapClientCredentialsAuthError } from './entra-auth-errors';

// Never propagate Axios errors. Their config, request, response and cause can
// include credentials, signed URLs and bodies, even after an ordinary GET.
export const httpClient = axios.create();

export class TermStoreError extends Error {
  constructor(message: string, readonly detail: {
    operation: string; status?: number; code?: string; message?: string; requestId?: string;
  }) {
    super(message);
  }

  get diagnostic() { return JSON.stringify(this.detail); }
}

/** Only the server log receives the diagnostic. Routes return the generic message. */
export function logRequestFailure(context: string, error: unknown): void {
  const detail = error instanceof TermStoreError ? error.diagnostic
    : error instanceof Error && !axios.isAxiosError(error) ? error.message : 'Request failed';
  console.error(context, detail);
}

function termMessage(value: unknown, bearer: string): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  // Only the fixed Term Store GETs need Graph's explanation. Omit suspect
  // messages altogether rather than logging part of an echoed credential.
  const sensitive = /[\x00-\x1f\x7f@?=&]|:\/\/|bearer|authorization|token|secret|password|cookie|[A-Za-z0-9_+/=-]{48}/i;
  if (value.length > 400 || sensitive.test(value) || (bearer && value.includes(bearer))) {
    return '[omitted]';
  }
  return value;
}

httpClient.interceptors.response.use(undefined, (failure: unknown) => {
  if (!axios.isAxiosError(failure)) throw new Error('HTTP request failed');

  const { response, config } = failure;
  const status = response?.status;
  const url = config?.url ?? '';
  if (url.startsWith('https://login.microsoftonline.com/')) {
    throw new Error(mapClientCredentialsAuthError(failure));
  }

  const message = status ? 'Request failed with status code ' + status : 'HTTP request failed';
  const termRequest = /^https:\/\/graph\.microsoft\.com\/(?:beta|(?:beta|v1\.0)\/sites\/[\w.-]+,[\da-f-]+,[\da-f-]+)\/termStore\/sets\/[\da-f-]+\/(terms\/[\da-f-]+\/)?children$/i.exec(url);
  if (termRequest && config?.method === 'get') {
    const graph = response?.data?.error;
    const id = response?.headers?.['request-id'] ?? graph?.innerError?.['request-id'];
    const code = graph?.code ?? failure.code;
    const bearer = String(config.headers?.Authorization ?? '').replace(/^Bearer\s+/i, '');
    throw new TermStoreError(message, {
      operation: termRequest[1] ? 'children' : 'roots',
      status,
      code: typeof code === 'string' && /^[\w.-]{1,64}$/.test(code) && code !== bearer ? code : undefined,
      message: termMessage(graph?.message, bearer),
      requestId: typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ? id : undefined,
    });
  }

  // Keep the status and numeric delay used for missing items, throttling
  // and media retries. Never attach the original error, even as a cause.
  const delay = response?.headers?.['retry-after'];
  const retryAfter = /^\d{1,8}$/.test(String(delay)) ? String(delay) : undefined;
  throw Object.assign(new Error(message), {
    response: response && { status, headers: { 'retry-after': retryAfter } },
  });
});
