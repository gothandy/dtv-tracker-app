/** Validation and persistence for Record Add, Edit, Bulk Add and consent collection. */
import { type ConsentType, currentConsentTerms, isConsentType, recordFormError, recordFormOptions } from '../../types/record-form';
import { consentChange } from './consent';
import type { SharePointRecord } from '../../types/sharepoint';
import type { RecordState } from '../../types/record-state';
import { ukDate } from '../../types/uk-date';
import { recordsRepository, type RecordFields } from './repositories/records-repository';
import { statesRepository } from './repositories/states-repository';
import { logDecision, type DecisionSource } from './repositories/decisions-repository';
import { currentRecord, findState, recordProfileId, recordDay, recordType } from './records';

/** Validate a manual Add or Edit against the complete item, writing only submitted fields.
 * The stored State determines the Type on edit. Hidden fields are never cleared by a form.
 */
export function recordDetails(body: Record<string, unknown>, existing?: SharePointRecord): RecordFields | string {
  const type = existing ? existing.State?.type : body.type;
  const state = body.state === undefined ? existing?.State?.name : body.state;
  const date = body.date === undefined ? recordDay(existing?.Date) : body.date;
  if (typeof type !== 'string' || typeof state !== 'string' || typeof date !== 'string') {
    return 'Choose a type, state and date.';
  }
  const options = recordFormOptions(type);
  const fields: RecordFields = {};
  const keys = { start: 'Start', end: 'End', subtype: 'Subtype', notes: 'Notes' } as const;
  for (const key of Object.keys(keys) as (keyof typeof keys)[]) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') return keys[key] + ' must be text';
    if (!options[key]) {
      if (value.trim()) return keys[key] + ' is not available for ' + type;
      continue;
    }
    if (value.trim() !== (existing?.[keys[key]] ?? '')) fields[keys[key]] = value.trim();
  }
  // Rejoining is a separate item. Preserve the dates of the ended membership.
  if (type === 'Charity Membership' && existing?.State?.name === 'End' &&
      state !== 'End' && body.intent !== 'correction') {
    return 'Add a new Record to rejoin after membership has ended.';
  }
  const error = recordFormError({
    type, state, date,
    start: fields.Start ?? existing?.Start ?? '',
    end: fields.End ?? existing?.End ?? '',
    subtype: fields.Subtype ?? existing?.Subtype ?? '',
    notes: fields.Notes ?? existing?.Notes ?? '',
  });
  return error || fields;
}

/** A caller must choose the item before saving. A change of State never chooses a new ID. */
type Target =
  | { intent: 'add'; profileId: number }
  | { intent: 'decision' | 'correction'; record: SharePointRecord };

type RecordSave = Target & { state: RecordState; date: string; fields: RecordFields };

/** Validate before writing so a batch can check every item before the first change. */
export function prepareRecordSave(
  target: Target, body: Record<string, unknown>, states: RecordState[],
): RecordSave | string {
  const existing = target.intent === 'add' ? undefined : target.record;
  const type = existing ? existing.State?.type : body.type;
  const name = body.state === undefined ? existing?.State?.name : body.state;
  const date = body.date === undefined && target.intent === 'correction' ? recordDay(existing?.Date) : body.date;
  if (typeof type !== 'string' || typeof name !== 'string' || typeof date !== 'string' || !date) {
    return 'Choose a type, state and date.';
  }
  if (target.intent === 'add' && (!Number.isSafeInteger(target.profileId) || target.profileId < 1)) {
    return 'Invalid profile ID.';
  }
  const state = findState(states, type, name);
  if (!state) return 'Choose a valid State for this Record Type.';
  const fields = recordDetails(body, existing);
  if (typeof fields === 'string') return fields;
  if (target.intent !== 'add') {
    if (body.state !== undefined && target.record.State?.id !== state.id) fields.StateLookupId = state.id;
    if (target.intent === 'correction' && !['state', 'date', 'start', 'end', 'subtype', 'notes'].some(key => body[key] !== undefined)) {
      return 'No valid fields to update';
    }
  }
  // Preserve the exact instant on corrections. A new action today gets its own time.
  const now = new Date();
  let savedDate = date;
  if (existing?.Date && date === recordDay(existing.Date)) savedDate = existing.Date;
  if (target.intent !== 'correction' && date === ukDate(now)) savedDate = now.toISOString();
  if (existing && savedDate !== existing.Date) fields.Date = savedDate;
  return { ...target, fields, state, date: savedDate };
}

/** Existing forms send State changes as decisions. Explicit intent also permits
 * same-State reconfirmation or correcting an erroneous State on a selected item. */
export function prepareRecordEdit(
  record: SharePointRecord, body: Record<string, unknown>, states: RecordState[],
): RecordSave | string {
  const changed = body.state !== undefined && body.state !== record.State?.name;
  const intent = body.intent === undefined ? (changed ? 'decision' : 'correction') : body.intent;
  if (intent !== 'decision' && intent !== 'correction') return 'Choose decision or correction.';
  if (isConsentType(record.State?.type) && intent === 'decision') {
    if (record.End || record.State?.name === 'Decline') return 'This agreement is closed. Add a new consent instead.';
    if (typeof body.date !== 'string' || !body.date) return 'Choose a decision date.';
    if (record.Date && body.date < recordDay(record.Date)) return 'This decision predates the current consent.';
    if ((body.notes !== undefined && body.notes !== (record.Notes ?? '')) ||
        (body.subtype !== undefined && body.subtype !== (record.Subtype ?? '')) ||
        (body.start !== undefined && body.start !== (record.Start ?? ''))) {
      return 'Keep the agreement details unchanged for a decision. Correct errors separately or add a new consent.';
    }
    if (body.state === 'Decline') body = { ...body, end: body.date };
    else if (body.end) return 'An open consent cannot have an End date.';
  }
  return prepareRecordSave({ intent, record }, body, states);
}

/** Match only the current agreement. The collection form supplies the submission
 * instant as well as its UK day. Manual entries already supply a calendar day. */
export function prepareConsentSave(
  profileId: number, body: Record<string, unknown>, records: SharePointRecord[], states: RecordState[], instant?: string,
): RecordSave | string {
  const { type, state, date, notes, subtype } = body;
  if (!isConsentType(type) || (state !== 'Accept' && state !== 'Decline') || typeof date !== 'string') {
    return 'Choose a consent, answer and date.';
  }
  if (typeof notes !== 'string' || typeof subtype !== 'string') return 'Provide an email address and terms.';
  const current = currentRecord(records, profileId, type);
  const change = consentChange(current, { type, state, date, email: notes, terms: subtype });
  if (typeof change === 'string') return change;
  const target: Target = change.record ? { intent: 'decision', record: change.record } : { intent: 'add', profileId };
  const save = prepareRecordSave(target, change.body, states);
  if (typeof save !== 'string' && instant) {
    save.date = instant;
    if (save.intent === 'decision') save.fields.Date = instant;
  }
  return save;
}

/** Audit the result only after the Record write succeeds. A same-day confirmation
 * is a decision even when it needs no patch. An unchanged correction is a no-op. */
export async function saveRecord(save: RecordSave, source: DecisionSource = 'Tracker'): Promise<SharePointRecord> {
  const { fields, state, date } = save;
  let saved: SharePointRecord;
  if (save.intent === 'add') {
    const values = { ...fields, ProfileLookupId: save.profileId, StateLookupId: state.id, Date: date };
    const id = await recordsRepository.create(values);
    saved = { ID: id, ...values, State: state } as SharePointRecord;
  } else {
    if (Object.keys(fields).length) await recordsRepository.update(save.record.ID, fields);
    else if (save.intent === 'correction') return save.record;
    saved = { ...save.record, ...fields, State: state };
  }
  // Only a decision or a correction to its State or Date belongs in the audit.
  if (save.intent === 'correction' && fields.StateLookupId === undefined && fields.Date === undefined) return saved;
  await logDecision(saved.ID, state.id, date, source);
  return saved;
}

/** The bulk form has no item picker. Only an unambiguous existing item can be updated. */
export function prepareBulkRecords(
  ids: unknown[], body: Record<string, unknown>, records: SharePointRecord[], states: RecordState[],
  addresses: Map<number, string[]> = new Map(),
): RecordSave[] | string {
  const byProfile = new Map<number, SharePointRecord[]>();
  for (const record of records) {
    const id = recordProfileId(record);
    if (id === undefined || recordType(record) !== body.type) continue;
    const items = byProfile.get(id) ?? [];
    items.push(record);
    byProfile.set(id, items);
  }
  const saves: RecordSave[] = [];
  const seen = new Set<number>();
  for (const value of ids) {
    const id = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return 'Invalid profile ID.';
    if (seen.has(id)) continue;
    seen.add(id);
    const items = (byProfile.get(id) ?? []).filter(item =>
      !(body.type === 'Charity Membership' && item.State?.name === 'End' && body.state !== 'End'));
    if (isConsentType(body.type)) {
      const emails = addresses.get(id) ?? [];
      if (emails.length !== 1) return `Profile ${id}: Collect consent individually to confirm the email address.`;
      const save = prepareConsentSave(id, { ...body, notes: emails[0], subtype: currentConsentTerms }, items, states);
      if (typeof save === 'string') return `Profile ${id}: ${save}`;
      saves.push(save);
      continue;
    }
    if (items.length > 1) return `Profile ${id} has multiple matching Records. Select the item on the Profile.`;
    const target: Target = items.length ? { intent: 'decision', record: items[0] } : { intent: 'add', profileId: id };
    const save = prepareRecordSave(target, body, states);
    if (typeof save === 'string') return `Profile ${id}: ${save} Check the individual Record before retrying.`;
    saves.push(save);
  }
  return saves;
}

/** Compare each Eventbrite answer with its own current Record, never Decisions.
 * Update the in-memory batch too, so later bookings see the same timestamp as a reload. */
export async function saveEventbriteConsent(
  records: SharePointRecord[],
  values: { profileId: number; type: ConsentType; state: 'Accept' | 'Decline'; date: string; email: string },
): Promise<'created' | 'updated' | 'unchanged'> {
  const { profileId, type, state, date, email } = values;
  const current = currentRecord(records, profileId, type);
  const incoming = Date.parse(date);
  if (!Number.isFinite(incoming) || !/T.*(?:Z|[+-]\d\d:\d\d)$/i.test(date)) return 'unchanged';
  if (current?.Date && !(incoming > Date.parse(current.Date))) return 'unchanged';
  const save = prepareConsentSave(profileId, {
    type, state, date: ukDate(new Date(incoming)), notes: email, subtype: 'v1.0',
  }, records, await statesRepository.getStates(), date);
  if (typeof save === 'string') throw new Error(save);
  const saved = await saveRecord(save, 'Eventbrite');
  if (save.intent === 'add') {
    records.push(saved);
    return 'created';
  }
  Object.assign(save.record, saved);
  return 'updated';
}
