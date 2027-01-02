import { SharePointRecord } from '../../types/sharepoint';
import { currentRecords, membershipOn, recordStateName, recordType } from './records';

export interface RecordFlags {
  isMember: boolean;
  cardStatus: string | null;
  isFirstAider: boolean;
  noPhoto: boolean;
  hasPrivacyConsent: boolean;
  isDofE: boolean;
}

/** Current and Missing rules use the latest State. Between checks all relevant periods. */
export function recordFlags(profileRecords: SharePointRecord[], day: string): RecordFlags {
  const current = currentRecords(profileRecords);
  const matches = (name: string) => current.some(r => {
    const icon = r.State?.config?.entryIcon;
    return icon?.name === name && icon.logic === 'Missing';
  });
  const card = current.find(r => recordType(r) === 'Discount Card');
  return {
    isMember: membershipOn(profileRecords, day).isMember,
    cardStatus: card ? recordStateName(card) || null : null,
    isFirstAider: between(profileRecords, day, 'First Aid'),
    noPhoto: !matches('Media'),
    hasPrivacyConsent: matches('Privacy'),
    isDofE: between(profileRecords, day, 'DofE'),
  };
}

/** Entry icons use current consent, and the session's calendar day for periods. */
export function entryRecordFlags(records: SharePointRecord[], sessionDate: string) {
  const day = sessionDate.slice(0, 10);
  const flags = recordFlags(records, day);
  return {
    isMember: flags.isMember,
    cardStatus: hasValidCard(records, day) ? 'Valid' : undefined,
    noPhoto: flags.noPhoto || undefined,
    isFirstAiderAvailable: flags.isFirstAider || undefined,
    isDofE: flags.isDofE || undefined,
  };
}

export function hasValidCard(records: SharePointRecord[], day: string): boolean {
  return !!day && records.some(r => recordType(r) === 'Discount Card' &&
    recordStateName(r) === 'Valid' && coversDay(r, day));
}

function coversDay(record: SharePointRecord, day: string): boolean {
  return !!record.End && day <= record.End.slice(0, 10) && (!record.Start || day >= record.Start.slice(0, 10));
}

function between(records: SharePointRecord[], day: string, name: string): boolean {
  return !!day && records.some(r => {
    const icon = r.State?.config?.entryIcon;
    return icon?.name === name && icon.logic === 'Between' &&
      (name !== 'DofE' || !!r.Start) && coversDay(r, day);
  });
}
