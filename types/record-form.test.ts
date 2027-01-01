import { describe, expect, it } from 'vitest'
import { initialDetails, recordFormError, recordFormOptions, subtypeSuggestions } from './record-form'
import { RECORD_TYPE_NAMES } from './record-types'

const date = '2026-09-01'
const certificate = { type: 'First Aid Certificate', state: 'Valid', date, ...initialDetails('First Aid Certificate', date) }

describe('Record form', () => {
  it('shows periods on agreements and dated items, and defaults Notes on minimal configurations', () => {
    expect(RECORD_TYPE_NAMES.filter(t => recordFormOptions(t).end)).toEqual([
      'Privacy Consent', 'Photo Consent', 'Discount Card', 'Parking Permit', 'First Aid Certificate', 'DofE',
    ])
    expect(recordFormOptions('First Aid Certificate').notes.multiline).toBe(true)
    expect(recordFormOptions('DofE').notes.multiline).toBe(false)
    expect(recordFormOptions('Parking Permit').notes.multiline).toBe(false)
    expect(recordFormOptions('Newsletter Consent').notes.label).toBe('Notes')
    for (const type of ['Privacy Consent', 'Photo Consent'] as const) {
      expect(recordFormOptions(type).notes).toMatchObject({ label: 'Email', multiline: false })
      expect(recordFormOptions(type).subtype).toMatchObject({ label: 'Terms', choices: ['v1.0'] })
      expect(initialDetails(type, date).subtype).toBe('v1.0')
    }
    expect(recordFormOptions('Parking Permit').notes.label).toBe('Vehicle Registration')
    expect(recordFormOptions('Discount Card').subtype).toBeUndefined()
    expect(recordFormError({ ...certificate, type: 'Discount Card', state: 'Invite' })).toBe('End is required.')
  })

  it('allows free text, an unknown issue date and an inclusive one-day certificate', () => {
    expect(recordFormError(certificate)).toBe('Expires is required.')
    const filled = { ...certificate, end: date, subtype: 'A brand new certificate' }
    expect(recordFormError(filled)).toBe('')
    expect(recordFormError({ ...filled, start: date })).toBe('')
    expect(recordFormError({ ...filled, start: '2026-09-02' })).toContain('Issued')
  })

  it('uses only distinct nonempty subtypes of the same type, in alphabetical order', () => {
    const examples = [' Outdoor ', 'outdoor', ' First Aid ', ' '].map(subtype => ({ ...certificate, subtype }))
    expect(subtypeSuggestions([...examples, { type: 'DofE', subtype: 'Gold' }], certificate.type))
      .toEqual(['First Aid', 'Outdoor'])
  })

  it('moves the DofE cohort on September 1 and restricts levels', () => {
    expect(initialDetails('DofE', '2026-08-31')).toMatchObject({ start: '2025-09-01', end: '2026-08-31' })
    const award = { type: 'DofE', date, state: 'Request', ...initialDetails('DofE', date) }
    expect(award).toMatchObject({ start: date, end: '2027-08-31' })
    expect(recordFormError(award)).toBe('Level is required.')
    expect(recordFormError({ ...award, subtype: 'Other' })).not.toBe('')
    for (const subtype of ['Bronze', 'Silver', 'Gold']) expect(recordFormError({ ...award, subtype })).toBe('')
  })
})
