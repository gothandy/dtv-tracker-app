import { describe, it, expect } from 'vitest'
import { sampleStates } from './sample-record-states'
import { recordDateText, recordDisplay, stateTypes, statesOfType, dateLabel, type RecordState } from './record-state'

const permit: RecordState = { id: 1, type: 'Parking Permit', name: 'Valid', config: { display: {
  beforeEnd: { label: 'Valid until', style: 'Active' },
  afterEnd: { label: 'Expired', style: 'Warn' },
} } }
const invited: RecordState = { id: 2, type: permit.type, name: 'Invite', config: { display: { stateDate: { label: 'Invited', style: 'Info' } } } }

it('uses End inclusively for period labels, never for an ordinary State', () => {
  const end = '2026-12-31'
  expect(recordDisplay(permit, end, end)).toEqual({ label: 'Valid until', style: 'active', displayDate: end })
  expect(recordDisplay(permit, end, '2027-01-01')).toEqual({ label: 'Expired', style: 'warn', displayDate: end })
  expect(recordDisplay(invited, end, '2027-01-01')).toEqual({ label: 'Invited', style: 'info' })
  const missingEnd = recordDisplay(permit, undefined, end)
  expect(recordDateText({ ...missingEnd, date: '2026-01-01' })).toBe('1 Jan 2026')
  expect(dateLabel(permit)).toBe('Date')
  expect(dateLabel(invited)).toBe('Invited')
})

it('offers all configured outcomes for a Type', () => {
  expect(statesOfType(sampleStates, 'DofE').map(s => s.name)).toEqual(['Request', 'Approve', 'Complete', 'Submit'])
})

describe('stateTypes and statesOfType', () => {
  const states: RecordState[] = [
    { id: 5, type: 'Privacy Consent', name: 'Consent' },
    { id: 2, type: 'Parking Permit', name: 'Decline' },
    { id: 1, type: 'Parking Permit', name: 'Invite' },
    { id: 4, type: 'Privacy Consent', name: 'Invite' },
    { id: 3, type: 'Parking Permit', name: 'Active' },
  ]
  it('lists the Types, and a Type’s States, by ID', () => {
    expect(stateTypes(states)).toEqual(['Parking Permit', 'Privacy Consent'])
    expect(statesOfType(states, 'Parking Permit').map(s => s.name)).toEqual(['Invite', 'Decline', 'Active'])
    expect(statesOfType(states, 'DofE')).toEqual([])
  })
})

it('uses the same calendar day on chips, cards and CSV, leaving unknown expiry blank', () => {
  const date = '2026-03-01T00:00:00Z'
  expect(recordDateText({ date })).toBe('1 Mar 2026')
  expect(recordDateText({ date, displayDate: '2027-08-31' })).toBe('31 Aug 2027')
  expect(recordDateText({ date, displayDate: '' })).toBe('')
})
