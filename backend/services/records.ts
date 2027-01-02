/**
 * Reading Records (Records v2, #322): the one place for a Record's Profile, Type and State, the
 * current Record of a Type, and how a Record shows. Records come from recordsRepository.getAll()
 * with their State attached; nothing else reads the Records Type or Status columns.
 */

import { ukDate, ukToday } from '../../types/uk-date';
import { recordFormOptions, subtypeSuggestions, type SubtypeSource } from '../../types/record-form';
import { SharePointRecord } from '../../types/sharepoint';
import { RULE_STATES, type RecordTypeName } from '../../types/record-types';
import type { RecordResponse } from '../../types/api-responses';
import { compareRecordDates, recordDisplay, type RecordState } from '../../types/record-state';
import { safeParseLookupId } from './data-layer';

/** The ID of the Profile this Record belongs to. */
export function recordProfileId(record: SharePointRecord): number | undefined {
  return safeParseLookupId(record.ProfileLookupId as unknown as string);
}

/** The Record's Type, from its State ('' if it has none). */
export function recordType(record: SharePointRecord): string {
  return record.State?.type ?? '';
}

/** The Name of the Record's State ('' if it has none): what the rules in code match on. */
export function recordStateName(record: SharePointRecord): string {
  return record.State?.name ?? '';
}

/** Whether the Record is of this Type (a known Type name, checked at compile time). */
export function isOfType(record: SharePointRecord, type: RecordTypeName): boolean {
  return recordType(record) === type;
}

/** This Profile's Records. */
export function recordsForProfile(records: SharePointRecord[], profileId: number): SharePointRecord[] {
  return records.filter(r => recordProfileId(r) === profileId);
}

/** Present a decision instant as a UK day without losing its time in storage. */
export function recordDay(value?: string): string {
  if (!value) return '';
  return value.includes('T') ? ukDate(new Date(value)) : value;
}

/** Calendar-only dates are the start of the UK day. Break exact ties by ID. */
function compareRecords(a: SharePointRecord, b: SharePointRecord): number {
  return compareRecordDates(decisionKey(a), decisionKey(b));
}

function decisionKey(record: SharePointRecord) {
  return {
    id: record.ID,
    date: recordDay(record.Date),
    ...(record.Date?.includes('T') ? { decisionTime: Date.parse(record.Date) } : {}),
  };
}

/** The Profile's current Record of this Type: the latest by Date, then the higher ID (#322 §1). */
export function currentRecord(records: SharePointRecord[], profileId: number, type: string): SharePointRecord | undefined {
  let current: SharePointRecord | undefined;
  for (const r of records) {
    if (recordProfileId(r) !== profileId || recordType(r) !== type) continue;
    if (!current || compareRecords(r, current) > 0) current = r;
  }
  return current;
}

/** Only the current Record of each Profile and Type (Records with no Profile or State are left out). */
export function currentRecords(records: SharePointRecord[]): SharePointRecord[] {
  const current = new Map<string, SharePointRecord>();
  for (const r of records) {
    const pid = recordProfileId(r);
    const type = recordType(r);
    if (pid === undefined || !type) continue;
    const key = `${pid}\u0000${type}`;
    const held = current.get(key);
    if (!held || compareRecords(r, held) > 0) current.set(key, r);
  }
  return [...current.values()];
}

/** The State with this Type and Name, if the States list has one. */
export function findState(states: RecordState[], type: string, name: string): RecordState | undefined {
  return states.find(s => s.type === type && s.name === name);
}

/** Only distinct free-text categories are needed for suggestions across Profiles. */
export function recordSubtypeSources(records: SharePointRecord[]): SubtypeSource[] {
  const items = records.map(r => ({ type: recordType(r), subtype: r.Subtype }));
  return [...new Set(items.map(r => r.type))].flatMap(type => {
    const field = recordFormOptions(type).subtype;
    if (!field || field.choices) return [];
    return subtypeSuggestions(items, type).map(subtype => ({ type, subtype }));
  });
}

/** The Record as the app shows it: its State, and the label and style it shows on `onDate` (YYYY-MM-DD). */
export function toRecordResponse(record: SharePointRecord, onDate: string): RecordResponse {
  const state = record.State;
  const name = recordStateName(record);
  return {
    ...decisionKey(record),
    type: recordType(record),
    stateId: state?.id,
    stateName: name,
    ...(state ? recordDisplay(state, record.End, onDate) : { label: name }),
    start: record.Start || undefined,
    end: record.End || undefined,
    subtype: record.Subtype || undefined,
    notes: record.Notes || undefined,
  };
}

/** Check one Profile's admission periods. A meeting on a boundary day needs evidence of timing. */
export function membershipOn(records: SharePointRecord[], day: string) {
  let active = 0;
  let needsReview = false;
  for (const record of records) {
    if (!isOfType(record, RULE_STATES.member.type)) continue;
    const state = recordStateName(record);
    if (state !== RULE_STATES.member.name && state !== 'End') continue;
    const start = record.Start?.slice(0, 10);
    const end = record.End?.slice(0, 10);
    if (!start || (state === 'End' && !end) || (end && end < start)) {
      needsReview = true;
      continue;
    }
    if (day === start || day === end) needsReview = true;
    if (day >= start && (!end || day < end)) active++;
  }
  return { isMember: active > 0, needsReview: needsReview || active > 1 };
}

/** Membership spans all periods. The card summary uses the latest item. */
export function buildBadgeLookups(records: SharePointRecord[], day = ukToday()): {
  memberIds: Set<number>;
  cardStatusMap: Map<number, string>;
} {
  const memberIds = new Set<number>();
  const cardStatusMap = new Map<number, string>();
  for (const record of records) {
    const pid = recordProfileId(record);
    if (pid !== undefined && membershipOn([record], day).isMember) memberIds.add(pid);
  }
  for (const r of currentRecords(records)) {
    const pid = recordProfileId(r)!;
    const name = recordStateName(r);
    if (isOfType(r, 'Discount Card') && name) cardStatusMap.set(pid, name);
  }
  return { memberIds, cardStatusMap };
}
