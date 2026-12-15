import { describe, expect, it } from 'vitest'
import { sampleStates } from '../../../../types/sample-record-states'
import { nextStates } from './recordTransitions'

const actions = (type: string, saved: string) => nextStates(sampleStates, type, saved).map(s => s.name)

describe('Sandbox Change State', () => {
  it('ends membership through Remove and starts any later invitation separately', () => {
    expect(actions('Charity Membership', 'Invite')).toEqual(['Accept', 'Decline'])
    expect(actions('Charity Membership', 'Accept')).toEqual(['Remove'])
    for (const saved of ['Decline', 'Remove']) expect(actions('Charity Membership', saved)).toEqual([])
  })

  it('lets people change their consent in either direction', () => {
    for (const type of ['Privacy Consent', 'Photo Consent', 'Newsletter Consent', 'Facebook Group']) {
      expect(actions(type, 'Accept')).toEqual(['Decline'])
      expect(actions(type, 'Decline')).toEqual(['Accept'])
    }
  })

  it('keeps acceptance, issue and redemption separate', () => {
    for (const type of ['Discount Card', 'Parking Permit', 'Bike Park Wales']) {
      const final = type === 'Bike Park Wales' ? 'Redeem' : 'Valid'
      expect(actions(type, 'Invite')).toEqual(['Accept', 'Decline'])
      expect(actions(type, 'Accept')).toEqual([final])
      expect(actions(type, final)).toEqual([])
    }
    expect(actions('First Aid Certificate', 'Valid')).toEqual([])
  })

  it('advances each award by one step and respects the configured restrictions', () => {
    expect(actions('DofE', 'Request')).toEqual(['Approve'])
    expect(actions('DofE', 'Approve')).toEqual(['Complete'])
    expect(actions('DofE', 'Complete')).toEqual(['Submit'])
    expect(actions('DofE', 'Submit')).toEqual([])
    expect(nextStates([{ id: 1, type: 'DofE', name: 'Submit', previous: 'Request' }], 'DofE', 'Complete')).toEqual([])
  })
})
