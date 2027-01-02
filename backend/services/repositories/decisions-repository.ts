/** Append-only SharePoint audit. No Decision rows are read, even on recovery. */
import { randomUUID } from 'node:crypto';
import { sharePoint } from '../../config';
import { sharePointClient } from '../sharepoint-client';

export type DecisionSource = 'Tracker' | 'Eventbrite';

interface Decision {
  Title: string;
  RecordLookupId: number;
  StateLookupId: number;
  Date: string;
  Source: DecisionSource;
}

/** Check metadata only. SharePoint enforces uniqueness across processes, even
 * when the first POST succeeded but its response was lost. */
export async function checkDecisionsList(fresh = false): Promise<string> {
  const { decisions, records, states } = sharePoint.lists;
  if (!decisions) throw new Error('Missing Lists/Decisions');
  const columns = await sharePointClient.getListColumns(decisions, { fresh });
  const field = (name: string) => columns.find(c => c.name === name);
  const lookupTo = (name: string, listId: string) => {
    const lookup = field(name)?.lookup;
    return !lookup?.allowMultipleValues && lookup?.listId?.toLowerCase() === listId.toLowerCase();
  };
  if (!field('Title')?.enforceUniqueValues) throw new Error('Decisions Title must enforce unique values');
  if (!lookupTo('Record', records) || !lookupTo('State', states)) throw new Error('Incorrect Decisions lookup targets');
  if (field('Date')?.dateTime?.format !== 'dateTime' || !field('Source')?.text || field('Source').text.allowMultipleLines) {
    throw new Error('Check Decisions Date and Source columns');
  }
  return decisions;
}

async function append(fields: Decision, retry = false): Promise<number> {
  const list = await checkDecisionsList(retry);
  return sharePointClient.createListItem(list, fields, ['Date']);
}

/** A new key per save, including identical same-day decisions. Only a retry
 * reuses the key. Keep the original snapshot so a later edit cannot change it. */
export async function logDecision(recordId: number, stateId: number, date: string, source: DecisionSource): Promise<void> {
  const fields: Decision = {
    Title: randomUUID(), RecordLookupId: recordId, StateLookupId: stateId, Date: date, Source: source,
  };
  // Bound the wait for optional audit work. A late response is safe because
  // the original request and its retry carry the same unique Title.
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      append(fields),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Timed out awaiting SharePoint')), 10_000);
      }),
    ]);
  } catch (error) {
    // The Record is already saved. A failed response here would encourage resubmission.
    const reason = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Decisions] Record saved, audit unconfirmed:', reason);
    console.error('[Decisions] Retry:', JSON.stringify({ site: sharePoint.siteUrl, ...fields }));
  } finally {
    clearTimeout(timeout);
  }
}

/** Only the maintenance command accepts a saved retry. Never copy arbitrary
 * supplied fields into SharePoint or redirect a retry to a different site. */
export async function retryDecision(json: string): Promise<number> {
  const { site, Title, RecordLookupId, StateLookupId, Date: date, Source } = JSON.parse(json);
  if (site !== sharePoint.siteUrl) throw new Error('Decision belongs to a different SharePoint site');
  if (typeof Title !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(Title) ||
      !Number.isSafeInteger(RecordLookupId) || RecordLookupId < 1 ||
      !Number.isSafeInteger(StateLookupId) || StateLookupId < 1 ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}($|T)/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date.slice(0, 10)).toISOString().slice(0, 10) !== date.slice(0, 10) ||
      (Source !== 'Tracker' && Source !== 'Eventbrite')) {
    throw new Error('Invalid Decision retry. Use the original JSON from the server log.');
  }
  return append({ Title, RecordLookupId, StateLookupId, Date: date, Source }, true);
}
