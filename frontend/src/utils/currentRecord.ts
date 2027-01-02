import type { RecordResponse } from '../../../types/api-responses'
import { compareRecordDates } from '../../../types/record-state'

/**
 * Whether a Record is its Profile's current Record of its Type: the latest by decision time, then the
 * higher ID; a blank Date is the earliest (as the server's records.ts, #322 §1).
 */
interface RecordKey { id: number; type: string; date?: string; decisionTime?: number; profileId?: number }

export function isCurrentRecord(records: RecordKey[], record: RecordKey): boolean {
  return !records.some(r =>
    r.id !== record.id && r.type === record.type && r.profileId === record.profileId &&
    compareRecordDates(r, record) > 0)
}

/** Keep the current entitlement visible while a newer cycle is being processed. */
export function profileSummary(records: RecordResponse[], day: string) {
  return records.filter(r => isCurrentRecord(records, r) ||
    ((r.type === 'Discount Card' || r.type === 'Parking Permit') &&
      r.stateName === 'Valid' && !!r.end && day <= r.end.slice(0, 10) &&
      (!r.start || day >= r.start.slice(0, 10))))
}
