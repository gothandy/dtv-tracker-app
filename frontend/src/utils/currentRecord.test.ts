import { describe, it, expect } from 'vitest'
import { isCurrentRecord, profileSummary } from './currentRecord'

describe('isCurrentRecord', () => {
  const records = [
    { id: 1, type: 'Photo Consent', date: '2025-01-01', profileId: 10 },
    { id: 2, type: 'Photo Consent', date: '2026-01-01', profileId: 10 },
    { id: 3, type: 'Photo Consent', date: '2026-01-01', profileId: 10 },
    { id: 4, type: 'Privacy Consent', date: '2020-01-01', profileId: 10 },
    { id: 5, type: 'Photo Consent', date: '2027-01-01', profileId: 11 },
    { id: 6, type: 'Photo Consent', profileId: 12 },
  ]
  it('prefers the later decision on the same day even when it has the lower ID', () => {
    const later = { ...records[1], decisionTime: 2000 }
    const earlier = { ...records[2], decisionTime: 1000 }
    expect(isCurrentRecord([earlier, later], later)).toBe(true)
    expect(isCurrentRecord([earlier, later], earlier)).toBe(false)
  })
  it('is the latest of the Profile’s Records of the Type, by Date then ID', () => {
    expect(records.filter(r => isCurrentRecord(records, r)).map(r => r.id)).toEqual([3, 4, 5, 6])
  })
})

it.each(['Parking Permit', 'Discount Card'])('shows active %s alongside renewal through the last valid day', type => {
  const valid = { id: 1, type, label: 'Valid until', stateName: 'Valid', date: '2025-04-01', start: '2025-04-01', end: '2026-03-31' }
  const pending = { id: 2, type, label: 'Pending', stateName: 'Accept', date: '2026-03-20' }
  const oldAward = { id: 3, type: 'DofE', label: 'Submitted', stateName: 'Submit', date: '2025-06-01' }
  const newAward = { ...oldAward, id: 4, date: '2026-03-20', stateName: 'Approve' }
  const list = [valid, pending, oldAward, newAward]
  expect(profileSummary(list, valid.end)).toEqual([valid, pending, newAward])
  expect(profileSummary(list, '2026-04-01')).toEqual([pending, newAward])
})
