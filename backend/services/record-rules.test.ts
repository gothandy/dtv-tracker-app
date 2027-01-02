import { sampleStates as targetStates } from '../../types/sample-record-states'
import { RECORD_TYPE_NAMES, RULE_STATES } from '../../types/record-types'
import { findState, toRecordResponse } from './records'
import { describe, it, expect } from 'vitest'
import { entryRecordFlags, recordFlags, hasValidCard } from './record-rules'

let id = 0
const record = (type: string, name: string, date?: string) =>
  ({ ID: ++id, ProfileLookupId: 10, State: targetStates.find(s => s.type === type && s.name === name), End: date, Date: date }) as any

const today = '2026-11-04'

describe('recordFlags', () => {
  it('gives today’s results for a Profile with one Record per Type', () => {
    expect(recordFlags([
      { ...record('Charity Membership', 'Admit'), Start: '2025-01-01' },
      record('Discount Card', 'Invite'),
      record('First Aid Certificate', 'Valid', '2027-01-01'),
      record('Photo Consent', 'Accept'),
      record('Privacy Consent', 'Accept'),
      { ...record('DofE', 'Approve', '2027-08-31'), Start: '2026-09-01' },
    ], today)).toEqual({
      isMember: true, cardStatus: 'Invite', isFirstAider: true, noPhoto: false, hasPrivacyConsent: true, isDofE: true,
    })
  })

  it('gives nothing for a Profile with no Records', () => {
    expect(recordFlags([], today)).toEqual({
      isMember: false, cardStatus: null, isFirstAider: false, noPhoto: true, hasPrivacyConsent: false, isDofE: false,
    })
  })

  it('reads each Type’s current Record, so a later State replaces an earlier one', () => {
    const flags = recordFlags([
      record('Charity Membership', 'Admit', '2025-01-01'),
      record('Charity Membership', 'End', '2026-01-01'),
      record('Photo Consent', 'Accept', '2025-01-01'),
      record('Photo Consent', 'Decline', '2026-02-01'),
      record('DofE', 'Approve', '2025-09-01'),
      record('DofE', 'Complete', '2026-06-01'),
    ], today)
    expect(flags).toMatchObject({ isMember: false, noPhoto: true, isDofE: false })
  })

  it('First Aider holds up to and including the certificate’s expiry, and a renewal counts', () => {
    expect(recordFlags([record('First Aid Certificate', 'Valid', today)], today).isFirstAider).toBe(true)
    expect(recordFlags([record('First Aid Certificate', 'Valid', '2026-11-03')], today).isFirstAider).toBe(false)
    expect(recordFlags([record('First Aid Certificate', 'Valid')], today).isFirstAider).toBe(false)
    expect(recordFlags([
      record('First Aid Certificate', 'Valid', '2026-01-01'),
      record('First Aid Certificate', 'Valid', '2029-01-01'),
    ], today).isFirstAider).toBe(true)
  })
})

it('checks both session boundaries and finds a valid item during a pending renewal', () => {
  const records = [
    { ...record('Discount Card', 'Valid', '2026-12-31'), Start: '2026-03-01' },
    record('Discount Card', 'Accept', '2027-01-01'),
  ]
  expect(hasValidCard(records, '2026-02-28')).toBe(false)
  expect(hasValidCard(records, '2026-03-01')).toBe(true)
  expect(hasValidCard(records, '2026-12-31')).toBe(true)
  expect(hasValidCard(records, '2027-01-01')).toBe(false)
})

it('uses the session day for all entry periods and the latest photo answer', () => {
  const records = [
    ...[record('Discount Card', 'Valid'), record('First Aid Certificate', 'Valid'), record('DofE', 'Approve')]
      .map(r => ({ ...r, Start: '2026-03-01', End: '2026-09-30', Date: '2026-03-01' })),
    record('Discount Card', 'Accept', '2026-09-01'),
    record('Charity Membership', 'Admit', '2026-03-01'),
    record('Charity Membership', 'End', '2026-03-01'),
    record('Photo Consent', 'Accept', '2026-03-01'),
    record('Photo Consent', 'Decline', '2026-10-01'),
  ]
  for (const date of ['2026-03-01', '2026-09-30T00:00:00Z']) {
    expect(entryRecordFlags(records, date)).toEqual({
      isMember: false, noPhoto: true, cardStatus: 'Valid', isFirstAiderAvailable: true, isDofE: true,
    })
  }
  for (const date of ['', '2026-02-28', '2026-10-01']) {
    expect(entryRecordFlags(records, date)).toEqual({ isMember: false, noPhoto: true })
  }
})

it('resolves every target State by Type and name, including all rule references', () => {
  expect(targetStates).toHaveLength(35)
  expect(new Set(targetStates.map(s => s.type))).toEqual(new Set(RECORD_TYPE_NAMES))
  for (const state of targetStates) {
    expect(findState(targetStates, state.type, state.name)).toBe(state)
    const item = record(state.type, state.name, today)
    const display = toRecordResponse(item, today)
    expect(display.stateId).toBe(state.id)
    expect(display.label).toBeTruthy()
    const flags = recordFlags([{ ...item, Start: today }], today)
    expect(flags.hasPrivacyConsent).toBe(state.type === 'Privacy Consent' && state.name === 'Accept')
    expect(flags.noPhoto).toBe(!(state.type === 'Photo Consent' && state.name === 'Accept'))
    expect(flags.isDofE).toBe(state.type === 'DofE' && state.name !== 'Request')
    expect(flags.isFirstAider).toBe(state.type === 'First Aid Certificate' && state.name === 'Valid')
  }
  for (const { type, name } of Object.values(RULE_STATES)) {
    expect(findState(targetStates, type, name)).toBeDefined()
  }
})

it.each(['Approve', 'Complete', 'Submit'])('requires both participation dates for DofE %s', name => {
  const award = record('DofE', name, '2026-12-31')
  expect(recordFlags([award], today).isDofE).toBe(false)
  award.Start = today
  expect(recordFlags([award], today).isDofE).toBe(true)
  expect(recordFlags([award], award.End).isDofE).toBe(true)
  expect(recordFlags([award], '2027-01-01').isDofE).toBe(false)
})
