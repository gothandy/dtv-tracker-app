import { describe, it, expect } from 'vitest'
import { membershipOn, recordSubtypeSources, buildBadgeLookups, currentRecord, currentRecords, findState, recordProfileId, recordStateName, recordType, recordsForProfile, toRecordResponse } from './records'
import type { RecordState } from '../../types/record-state'

let nextStateId = 100
const state = (type: string, name: string, extra: Partial<RecordState> = {}): RecordState => ({ id: nextStateId++, type, name, ...extra })
const record = (id: number, profileId: number | string | undefined, type: string, name: string, date?: string) =>
  ({ ID: id, ProfileLookupId: profileId, State: state(type, name), Date: date }) as any

describe('recordProfileId', () => {
  it('reads the Profile lookup, whether SharePoint gives a number or a string', () => {
    expect(recordProfileId(record(1, 12, 'Photo Consent', 'Accept'))).toBe(12)
    expect(recordProfileId(record(1, '12', 'Photo Consent', 'Accept'))).toBe(12)
    expect(recordProfileId(record(1, undefined, 'Photo Consent', 'Accept'))).toBeUndefined()
  })
})

describe('recordType and recordStateName', () => {
  it('come from the State, not the old columns', () => {
    const r = { ID: 1, Type: 'Old', Status: 'Old', State: state('Photo Consent', 'Accept') } as any
    expect(recordType(r)).toBe('Photo Consent')
    expect(recordStateName(r)).toBe('Accept')
  })

  it('are blank for a Record with no State', () => {
    expect(recordType({ ID: 1, Type: 'Photo Consent' } as any)).toBe('')
    expect(recordStateName({ ID: 1, Status: 'Accept' } as any)).toBe('')
  })
})

describe('currentRecord and recordsForProfile', () => {
  const records = [
    record(1, 10, 'Photo Consent', 'Decline', '2026-01-01'),
    record(2, 11, 'Photo Consent', 'Accept', '2026-01-01'),
    record(3, 10, 'Photo Consent', 'Accept', '2026-03-01'),
    record(4, 10, 'Privacy Consent', 'Accept'),
    record(5, 10, 'Photo Consent', 'Withdrawn', '2026-03-01'),
    record(6, 10, 'Photo Consent', 'Invite'),
  ]

  it('is the latest by Date, then the higher ID; a blank Date is the earliest', () => {
    expect(currentRecord(records, 10, 'Photo Consent')?.ID).toBe(5)
    expect(currentRecord(records, 11, 'Photo Consent')?.ID).toBe(2)
    expect(currentRecord(records, 10, 'Privacy Consent')?.ID).toBe(4)
    expect(currentRecord(records, 12, 'Photo Consent')).toBeUndefined()
  })

  it('selects the latest decision independently of expiry and item ID', () => {
    const permits = [
      record(1, 10, 'Parking Permit', 'Invite', '2026-03-01T16:00:00Z'),
      { ...record(2, 10, 'Parking Permit', 'Valid', '2026-03-01T08:00:00Z'), End: '2026-03-31' },
    ]
    expect(currentRecord(permits, 10, 'Parking Permit')?.ID).toBe(1)
    expect(currentRecords(permits)).toEqual([permits[0]])
  })

  it('currentRecords keeps one Record per Profile and Type, leaving out Records with no Profile or State', () => {
    const list = [...records, record(7, undefined, 'Photo Consent', 'Accept'), { ID: 8, ProfileLookupId: 10 } as any]
    expect(currentRecords(list).map(r => r.ID).sort()).toEqual([2, 4, 5])
  })

  it('lists only that Profile’s Records', () => {
    expect(recordsForProfile(records, 10).map(r => r.ID)).toEqual([1, 3, 4, 5, 6])
  })
})

describe('findState', () => {
  it('matches on Type, then Name', () => {
    const states = [state('Photo Consent', 'Accept'), state('Privacy Consent', 'Accept')]
    expect(findState(states, 'Privacy Consent', 'Accept')).toBe(states[1])
    expect(findState(states, 'Discount Card', 'Accept')).toBeUndefined()
  })
})

describe('buildBadgeLookups', () => {
  it('finds members and each Profile’s Discount Card State from their current Records', () => {
    const { memberIds, cardStatusMap } = buildBadgeLookups([
      { ...record(1, 10, 'Charity Membership', 'Admit'), Start: '2025-01-01' },
      record(2, 11, 'Charity Membership', 'Invite'),
      record(3, 10, 'Discount Card', 'Invite', '2026-01-01'),
      record(4, 10, 'Discount Card', 'Accept', '2026-02-01'),
      { ...record(5, undefined, 'Charity Membership', 'Admit'), Start: '2025-01-01' },
      { ...record(6, 12, 'Charity Membership', 'End'), Start: '2025-01-01', End: '2026-01-01' },
      record(7, 10, 'Charity Membership', 'Invite', '2026-01-01'),
    ], '2026-03-01')
    expect([...memberIds]).toEqual([10])
    expect(cardStatusMap.get(10)).toBe('Accept')
    expect(cardStatusMap.has(11)).toBe(false)
  })
})

describe('toRecordResponse', () => {
  it('gives the State, and the label and style it shows on the day', () => {
    const permit = state('Parking Permit', 'Active', { config: { display: { beforeEnd: { label: 'Expires', style: 'Active' }, afterEnd: { label: 'Expired', style: 'Warn' } } } })
    const r = { ID: 7, ProfileLookupId: 10, State: permit, Date: '2026-01-01', End: '2026-12-31', Notes: 'AB12 CDE' } as any
    expect(toRecordResponse(r, '2026-11-04')).toEqual({
      id: 7, type: 'Parking Permit', stateId: permit.id, stateName: 'Active',
      label: 'Expires', style: 'active', date: '2026-01-01', displayDate: '2026-12-31', end: '2026-12-31', notes: 'AB12 CDE',
    })
    expect(toRecordResponse(r, '2027-01-01')).toMatchObject({ label: 'Expired', style: 'warn' })
  })

  it('shows the State Name for a From State with no labels', () => {
    expect(toRecordResponse(record(1, 10, 'Photo Consent', 'Accept', '2026-01-01'), '2026-11-04')).toMatchObject({ label: 'Accept', style: undefined })
  })
})

it('offers only unique free-text classifications, without notes or identifiers', () => {
  const first = { ...record(1, 10, 'First Aid Certificate', 'Valid'), Subtype: ' First Aid at Work ', Notes: 'Private' }
  expect(recordSubtypeSources([
    first, { ...first, ID: 2, Subtype: 'first aid at work' },
    { ...record(3, 11, 'DofE', 'Approve'), Subtype: 'Gold' },
    { ...record(4, 11, 'Photo Consent', 'Accept'), Notes: 'Private' },
  ])).toEqual([{ type: 'First Aid Certificate', subtype: 'First Aid at Work' }])
})

it('checks membership across a gap, flags uncertain meeting dates and ignores pending applications', () => {
  const period = { ...record(1, 10, 'Charity Membership', 'End'), Start: '2024-01-01', End: '2025-01-01' }
  const rejoin = { ...record(2, 10, 'Charity Membership', 'Admit'), Start: '2026-01-01' }
  const items = [rejoin, record(3, 10, 'Charity Membership', 'Apply'), period]
  expect(membershipOn(items, '2024-12-31')).toEqual({ isMember: true, needsReview: false })
  expect(membershipOn(items, period.End)).toEqual({ isMember: false, needsReview: true })
  expect(membershipOn(items, '2025-06-01')).toEqual({ isMember: false, needsReview: false })
  expect(membershipOn(items, rejoin.Start)).toEqual({ isMember: true, needsReview: true })
  expect(membershipOn(items, '2026-02-01')).toEqual({ isMember: true, needsReview: false })
  expect(membershipOn([{ ...period, End: '' }], '2026-02-01')).toEqual({ isMember: false, needsReview: true })
  expect(membershipOn([...items, { ...period, End: '2027-01-01' }], '2026-02-01').needsReview).toBe(true)
})
