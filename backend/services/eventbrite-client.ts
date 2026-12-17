/**
 * Eventbrite API Client
 *
 * Thin wrapper around the Eventbrite v3 API.
 * Settings: eventbrite in backend/config.ts.
 */

import { eventbrite } from '../config';

const BASE_URL = 'https://www.eventbriteapi.com/v3';

export interface EventbriteAnswer {
  question_id: string;
  question: string;
  answer: string;
}

export interface EventbriteAttendee {
  id: string;
  created: string;
  event_id?: string;
  order_id?: string;
  order?: { email?: string };
  profile: {
    name: string;
    email: string;
    first_name?: string;
    last_name?: string;
  };
  status: string;
  checked_in: boolean;
  ticket_class_name?: string;
  answers?: EventbriteAnswer[];
}

/** Complete Python bytes literal, including spaces inside the quotes. */
const PYTHON_BYTES_LITERAL = /[bB](['"])((?:\\.|(?!\1).)*)\1/g;

/**
 * Interprets a Python bytes-literal payload: `\xNN` as a byte, then UTF-8.
 * `b'Jos\xc3\xa9'` → `José`. Also unescapes quotes and backslashes.
 */
function unescapePythonBytesContent(value: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] !== '\\' || i + 1 >= value.length) {
      const code = value.charCodeAt(i);
      if (code <= 0xff) bytes.push(code);
      else bytes.push(...Buffer.from(value[i], 'utf8'));
      continue;
    }

    const next = value[i + 1];
    if (next === 'x' && i + 3 < value.length) {
      const hex = value.slice(i + 2, i + 4);
      if (/^[0-9a-fA-F]{2}$/.test(hex)) {
        bytes.push(parseInt(hex, 16));
        i += 3;
        continue;
      }
    }

    const simple: Record<string, number> = { n: 0x0a, t: 0x09, r: 0x0d, "'": 0x27, '"': 0x22, '\\': 0x5c };
    if (next in simple) {
      bytes.push(simple[next]);
      i += 1;
      continue;
    }

    bytes.push(value.charCodeAt(i + 1));
    i += 1;
  }
  return Buffer.from(bytes).toString('utf8');
}

/**
 * Strips Python bytes-literal wrapping that Eventbrite occasionally returns
 * as attendee names, e.g. `b'PAUL' b'HARTWELL'` → `PAUL HARTWELL` and
 * `b'Mary Jane' b'Smith'` → `Mary Jane Smith`, `b'Jos\xc3\xa9'` → `José`.
 * Real names (including apostrophes) are left unchanged.
 */
export function decodePythonBytesName(name: string | undefined): string {
  if (!name) return '';
  const trimmed = name.trim();
  if (!trimmed) return '';

  PYTHON_BYTES_LITERAL.lastIndex = 0;
  let decodedAny = false;
  const result = trimmed.replace(PYTHON_BYTES_LITERAL, (_match, _quote, content: string) => {
    decodedAny = true;
    return unescapePythonBytesContent(content);
  });
  return decodedAny ? result.replace(/\s+/g, ' ').trim() : trimmed;
}

function decodeNameField(value: string | undefined): string | undefined {
  if (!value) return value;
  return decodePythonBytesName(value) || value;
}

function normaliseAttendee(attendee: EventbriteAttendee): EventbriteAttendee {
  const profile = attendee.profile;
  if (!profile) return attendee;
  return {
    ...attendee,
    profile: {
      ...profile,
      name: decodeNameField(profile.name) ?? profile.name,
      first_name: decodeNameField(profile.first_name),
      last_name: decodeNameField(profile.last_name)
    }
  };
}

const TRANSIENT_STATUSES = new Set([429, 502, 503]);
const MAX_ATTEMPTS = 3;

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Readable Eventbrite HTTP error — strips HTML gateway pages. */
export function formatEventbriteError(status: number, body: string): string {
  if (status === 502 || status === 503) {
    return `Eventbrite API ${status} — their service is temporarily unavailable. Try again shortly.`;
  }
  const snippet = stripHtml(body).slice(0, 160);
  return snippet ? `Eventbrite API ${status}: ${snippet}` : `Eventbrite API ${status}`;
}

async function fetchEventbrite<T>(path: string): Promise<T> {
  const apiKey = eventbrite.apiKey;

  const url = `${BASE_URL}${path}`;
  console.log(`[Eventbrite] GET ${url}`);

  let lastStatus = 0;
  let lastBody = '';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (res.ok) return res.json() as Promise<T>;

    lastStatus = res.status;
    lastBody = await res.text();
    if (!TRANSIENT_STATUSES.has(res.status) || attempt === MAX_ATTEMPTS) break;

    const delayMs = 1000 * 2 ** (attempt - 1);
    console.warn(`[Eventbrite] ${res.status} on ${path} — retry ${attempt}/${MAX_ATTEMPTS - 1} in ${delayMs}ms`);
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }

  throw new Error(formatEventbriteError(lastStatus, lastBody));
}

export interface EventbriteEvent {
  id: string;
  seriesId?: string;
  name: string;
  /** Local (UK) time, e.g. 2026-12-04T18:30:00 */
  startDate: string;
  /** Local (UK) time */
  endDate?: string;
  localStart?: string;
  localEnd?: string;
  /** Eventbrite's short summary (the line under the title) */
  summary?: string;
  description?: string;
}

export async function getOrgEvents(): Promise<EventbriteEvent[]> {
  const orgId = eventbrite.organizationId;

  const all: EventbriteEvent[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const data = await fetchEventbrite<{
      events: Array<{
        id: string;
        series_id?: string;
        name?: { text?: string };
        start?: { utc?: string; local?: string };
        end?: { utc?: string; local?: string };
        summary?: string;
        description?: { text?: string };
      }>;
      pagination: { has_more_items: boolean };
    }>(`/organizations/${orgId}/events/?status=live&page_size=100&page=${page}`);

    for (const e of (data.events || [])) {
      all.push({
        id: e.id,
        seriesId: e.series_id || undefined,
        name: e.name?.text || '',
        startDate: e.start?.local || e.start?.utc || '',
        endDate: e.end?.local || e.end?.utc || undefined,
        localStart: e.start?.local,
        localEnd: e.end?.local,
        summary: e.summary || undefined,
        description: e.description?.text || undefined
      });
    }

    hasMore = data.pagination?.has_more_items || false;
    page++;
  }

  return all;
}


export async function getAttendees(eventId: string, changedSince?: Date): Promise<EventbriteAttendee[]> {
  const all: EventbriteAttendee[] = [];
  let page = 1;
  let hasMore = true;

  const sinceParam = changedSince
    ? `&changed_since=${encodeURIComponent(changedSince.toISOString().replace(/\.\d{3}Z$/, 'Z'))}`
    : '';

  while (hasMore) {
    const data = await fetchEventbrite<{
      attendees: EventbriteAttendee[];
      pagination: { has_more_items: boolean; page_number: number };
    }>(`/events/${eventId}/attendees/?status=attending&expand=answers,order&page=${page}${sinceParam}`);

    all.push(...(data.attendees || []).map(normaliseAttendee));
    hasMore = data.pagination?.has_more_items || false;
    page++;
  }

  return all;
}

export async function getCancelledAttendees(eventId: string): Promise<EventbriteAttendee[]> {
  const all: EventbriteAttendee[] = [];
  let page = 1;
  let hasMore = true;

  while (hasMore) {
    const data = await fetchEventbrite<{
      attendees: EventbriteAttendee[];
      pagination: { has_more_items: boolean };
    }>(`/events/${eventId}/attendees/?status=not_attending&expand=answers,order&page=${page}`);

    all.push(...(data.attendees || []).map(normaliseAttendee));
    hasMore = data.pagination?.has_more_items || false;
    page++;
  }

  return all;
}

export interface EventbriteConfigCheck {
  eventId: string;
  eventName: string;
  hasChildTicket: boolean;
  hasPrivacyConsentQuestion: boolean;
  hasPhotoConsentQuestion: boolean;
  consentQuestionsPerAttendee: boolean;
}

export async function getEventSchedule(eventId: string) {
  return fetchEventbrite<{ start?: { local?: string }; end?: { local?: string } }>(`/events/${eventId}/`);
}

export async function getEventConfigCheck(eventId: string, eventName: string): Promise<EventbriteConfigCheck> {
  const [ticketData, questionData] = await Promise.all([
    fetchEventbrite<{ ticket_classes: Array<{ name: string }> }>(`/events/${eventId}/ticket_classes/`),
    fetchEventbrite<{ questions: Array<{ respondent: string; question: { text: string } }> }>(`/events/${eventId}/questions/`)
  ]);

  const tickets = ticketData.ticket_classes || [];
  const questions = questionData.questions || [];

  return {
    eventId,
    eventName,
    hasChildTicket: tickets.some(t => t.name.toLowerCase().includes('child')),
    hasPrivacyConsentQuestion: questions.some(q => q.question.text === 'Personal Data Consent'),
    hasPhotoConsentQuestion: questions.some(q => q.question.text === 'Photo and Video Consent'),
    consentQuestionsPerAttendee: questions.some(q => q.respondent === 'attendee')
  };
}
