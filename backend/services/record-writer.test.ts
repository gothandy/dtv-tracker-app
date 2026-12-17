import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./repositories/records-repository', () => ({
  recordsRepository: { create: vi.fn(), update: vi.fn() },
}))
vi.mock('./repositories/states-repository', () => ({
  statesRepository: { getStates: vi.fn() },
}))

import { recordsRepository } from './repositories/records-repository'
import { statesRepository } from './repositories/states-repository'
import { createRecord, setRecordState, recordDetails } from './record-writer'

const states = [
  { id: 1, type: 'Photo Consent', name: 'Accept' },
  { id: 2, type: 'Photo Consent', name: 'Decline' },
]
const record = (id: number, profileId: number, name: string, date = '2025-01-01') =>
  ({ ID: id, ProfileLookupId: profileId, State: states.find(s => s.name === name), Date: date }) as any

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(recordsRepository.create).mockResolvedValue(50)
  vi.mocked(recordsRepository.update).mockResolvedValue(undefined)
  vi.mocked(statesRepository.getStates).mockResolvedValue(states)
})

describe('createRecord', () => {
  it('writes the Profile, the State lookup and Date, and returns the Record with its State', async () => {
    const created = await createRecord({ profileId: 10, type: 'Photo Consent', state: 'Accept', date: '2026-11-03' })
    expect(recordsRepository.create).toHaveBeenCalledWith({ ProfileLookupId: 10, StateLookupId: 1, Date: '2026-11-03' })
    expect(created.ID).toBe(50)
    expect(created.State).toEqual(states[0])
  })

  it('says plainly when the States list has no such State, and writes nothing', async () => {
    await expect(createRecord({ profileId: 10, type: 'Photo Consent', state: 'Withdrawn', date: '2026-11-03' }))
      .rejects.toThrow('The States list has no State "Withdrawn" for Photo Consent')
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })
})

describe('setRecordState', () => {
  const values = { profileId: 10, type: 'Photo Consent', state: 'Decline', date: '2026-11-03' }

  it('creates a Record when the Profile has none of the Type, and adds it to the batch', async () => {
    const records = [record(1, 11, 'Accept')]
    expect(await setRecordState(records, values, 'refreshDate')).toBe('created')
    expect(records.map(r => r.ID)).toEqual([1, 50])
  })

  it('creates a new Record when the current State is different, leaving the old one as it was', async () => {
    const records = [record(1, 10, 'Accept', '2025-01-01')]
    expect(await setRecordState(records, values, 'refreshDate')).toBe('created')
    expect(recordsRepository.create).toHaveBeenCalledWith({ ProfileLookupId: 10, StateLookupId: 2, Date: '2026-11-03' })
    expect(recordsRepository.update).not.toHaveBeenCalled()
  })

  it('compares with the current Record (the latest by Date), not an older one', async () => {
    const records = [record(1, 10, 'Decline', '2025-01-01'), record(2, 10, 'Accept', '2025-06-01')]
    expect(await setRecordState(records, values, 'leave')).toBe('created')
  })

  it('the same State: refreshDate sets its Date; leave changes nothing', async () => {
    const records = [record(1, 10, 'Decline', '2025-01-01')]
    expect(await setRecordState(records, values, 'leave')).toBe('unchanged')
    expect(recordsRepository.update).not.toHaveBeenCalled()
    expect(await setRecordState(records, values, 'refreshDate')).toBe('updated')
    expect(recordsRepository.update).toHaveBeenCalledWith(1, { Date: '2026-11-03' })
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })
})

describe('manual Record details', () => {
  const certificate = { type: 'First Aid Certificate', state: 'Valid', date: '2026-12-01', end: '2029-12-01' }
  it('maps certificate details, keeping the date separate and omitting an unknown start', () => {
    expect(recordDetails({ ...certificate, start: '', subtype: ' Outdoor First Aid ', notes: ' Ref 1 ' }))
      .toEqual({ End: '2029-12-01', Subtype: 'Outdoor First Aid', Notes: 'Ref 1' })
    expect(recordDetails({ ...certificate, end: '' })).toBe('Expires is required.')
    expect(recordDetails({ ...certificate, end: '2029-02-29' })).toBe('Invalid Expires')
    expect(recordDetails({ ...certificate, date: 'not-a-day' })).toBe('Invalid Date')
  })

  it('preserves blank lines and plain text in certificate notes', () => {
    const notes = 'First line, "quoted"\n\nSecond line & <test>'
    expect(recordDetails({ ...certificate, notes })).toMatchObject({ Notes: notes })
  })

  it('validates partial edits against saved values and supports clearing optional details', () => {
    const saved = { ...record(1, 10, 'Accept'), State: { type: certificate.type, name: certificate.state },
      Start: '2026-12-01', End: '2029-12-01', Subtype: 'Outdoor First Aid' }
    expect(recordDetails({ notes: 'Ref 2' }, saved)).toEqual({ Notes: 'Ref 2' })
    expect(recordDetails({ start: '', subtype: '' }, saved)).toEqual({ Start: '', Subtype: '' })
    expect(recordDetails({ end: '2025-12-01' }, saved)).toContain('Issued must be')
  })

  it('enforces the configured level and prevents details for a hidden field', () => {
    const award = { ...certificate, type: 'DofE', state: 'Request', start: '2026-09-01' }
    expect(recordDetails({ ...award, subtype: 'Platinum' })).toBe('Choose a listed value.')
    expect(recordDetails({ ...award, subtype: 'Silver', notes: 'Sample ID' })).toMatchObject({ Subtype: 'Silver', Notes: 'Sample ID' })
    expect(recordDetails({ type: 'Photo Consent', state: 'Accept', date: certificate.date, start: '', end: '', subtype: '' })).toEqual({})
    expect(recordDetails({ ...certificate, type: 'Photo Consent' })).toContain('not available')
  })
})
