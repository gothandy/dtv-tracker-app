import { describe, it, expect } from 'vitest'
import { canChooseState, recordDisplay, stateTypes, statesOfType, dateLabel, type RecordState } from './record-state'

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
  expect(dateLabel(permit)).toBe('Date')
  expect(dateLabel(invited)).toBe('Invited')
})

it('restricts transitions by the saved name but allows correcting the same State', () => {
  const submit = { id: 4, type: 'DofE', name: 'Submit', previous: 'Complete' }
  expect(canChooseState(submit)).toBe(false)
  expect(canChooseState(submit, 'Approve')).toBe(false)
  expect(canChooseState(submit, 'Complete')).toBe(true)
  expect(canChooseState(submit, 'Submit')).toBe(true)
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
