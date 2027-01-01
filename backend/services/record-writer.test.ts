import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./repositories/records-repository', () => ({
  recordsRepository: { create: vi.fn(), update: vi.fn() },
}))
vi.mock('./repositories/states-repository', () => ({
  statesRepository: { getStates: vi.fn() },
}))
vi.mock('./repositories/decisions-repository', () => ({ logDecision: vi.fn() }))

import { logDecision } from './repositories/decisions-repository'
import { recordsRepository } from './repositories/records-repository'
import { statesRepository } from './repositories/states-repository'
import { prepareRecordSave, prepareRecordEdit, prepareBulkRecords, saveRecord, saveConsentAnswer, recordDetails } from './record-writer'

const states = [
  { id: 1, type: 'Photo Consent', name: 'Accept' },
  { id: 2, type: 'Photo Consent', name: 'Decline' },
  { id: 3, type: 'DofE', name: 'Request' },
  { id: 4, type: 'DofE', name: 'Approve' },
  { id: 5, type: 'First Aid Certificate', name: 'Valid' },
]
const record = (id: number, profileId: number, name: string, date = '2025-01-01') =>
  ({ ID: id, ProfileLookupId: profileId, State: states.find(s => s.name === name), Date: date }) as any

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(recordsRepository.create).mockResolvedValue(50)
  vi.mocked(recordsRepository.update).mockResolvedValue(undefined)
  vi.mocked(statesRepository.getStates).mockResolvedValue(states)
})

const date = '2026-11-03'
const award = {
  ...record(7, 10, 'Request'), StateLookupId: 3,
  Start: '2026-09-01', End: '2027-08-31', Subtype: 'Bronze', Notes: '12345',
}
function valid<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result)
  return result
}

describe('Record save intent', () => {
  it('creates a distinct item with its Profile, State lookup and decision date', async () => {
    const plan = valid(prepareRecordSave({ intent: 'add', profileId: 10 },
      { type: 'Photo Consent', state: 'Accept', date }, states))
    const created = await saveRecord(plan)
    expect(recordsRepository.create).toHaveBeenCalledWith({ ProfileLookupId: 10, StateLookupId: 1, Date: date })
    expect(created).toMatchObject({ ID: 50, State: states[0] })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(50, 1, date, 'Tracker')
  })

  it('keeps the selected award and its details when the State changes', async () => {
    const plan = valid(prepareRecordEdit(award, { state: 'Approve', date }, states))
    expect(plan.intent).toBe('decision')
    const result = await saveRecord(plan)
    expect(result).toMatchObject({ ...award, StateLookupId: 4, State: states[3], Date: date })
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { StateLookupId: 4, Date: date })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, date, 'Tracker')
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })

  it('can correct a mistaken State without changing the original date', async () => {
    const plan = valid(prepareRecordEdit(award, { state: 'Approve', intent: 'correction' }, states))
    expect(plan.intent).toBe('correction')
    expect((await saveRecord(plan)).Date).toBe(award.Date)
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { StateLookupId: 4 })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, award.Date, 'Tracker')
  })

  it('treats partial edits as corrections and only patches changed fields', async () => {
    const plan = valid(prepareRecordEdit(award, { notes: '', subtype: 'Bronze' }, states))
    expect(plan.intent).toBe('correction')
    await saveRecord(plan)
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { Notes: '' })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 3, award.Date, 'Tracker')
  })

  it('audits the corrected date, keeping the same State', async () => {
    await saveRecord(valid(prepareRecordEdit(award, { date }, states)))
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 3, date, 'Tracker')
  })

  it('leaves a no-op correction out of the audit', async () => {
    await saveRecord(valid(prepareRecordEdit(award, { notes: award.Notes }, states)))
    expect(recordsRepository.update).not.toHaveBeenCalled()
    expect(logDecision).not.toHaveBeenCalled()
  })

  it('never audits a failed Record write', async () => {
    vi.mocked(recordsRepository.create).mockRejectedValueOnce(new Error('Create failed'))
    vi.mocked(recordsRepository.update).mockRejectedValueOnce(new Error('Update failed'))
    const add = valid(prepareRecordSave({ intent: 'add', profileId: 10 },
      { type: 'Photo Consent', state: 'Accept', date }, states))
    await expect(saveRecord(add)).rejects.toThrow('Create failed')
    await expect(saveRecord(valid(prepareRecordEdit(award, { notes: 'Corrected' }, states)))).rejects.toThrow('Update failed')
    expect(logDecision).not.toHaveBeenCalled()
  })

  it('preserves decision intent on a same-day reconfirmation even without a field change', async () => {
    const plan = valid(prepareRecordEdit(award, { intent: 'decision', state: 'Request', date: award.Date }, states))
    expect(plan.intent).toBe('decision')
    await saveRecord(plan)
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 3, award.Date, 'Tracker')
    expect(recordsRepository.update).not.toHaveBeenCalled()
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })

  it.each([
    { state: 'Approve' }, { state: 'Approve', date: '2026-02-29' },
    { state: 'Accept', date }, { intent: 'add', date }, { intent: 'decision' }, {},
  ])('rejects invalid changes before saving %j', body => {
    expect(typeof prepareRecordEdit(award, body, states)).toBe('string')
    expect(recordsRepository.update).not.toHaveBeenCalled()
  })
})

describe('Bulk Add preflight', () => {
  it('validates the whole batch before writing, including a missing award for the last Profile', () => {
    const plan = prepareBulkRecords([10, 11], { type: 'DofE', state: 'Approve', date }, [award], states)
    expect(plan).toContain('required')
    expect(recordsRepository.create).not.toHaveBeenCalled()
    expect(recordsRepository.update).not.toHaveBeenCalled()
  })

  it('rejects the same missing expiry as individual Add', () => {
    const form = { type: 'First Aid Certificate', state: 'Valid', date }
    expect(prepareBulkRecords([10], form, [], states)).toContain('Expires is required.')
    expect(prepareRecordSave({ intent: 'add', profileId: 10 }, form, states)).toBe('Expires is required.')
  })

  it('de-duplicates Profile IDs and keeps the ID of a single existing award', async () => {
    const plans = valid(prepareBulkRecords([10, '10'], { type: 'DofE', state: 'Approve', date }, [award], states))
    expect(plans).toHaveLength(1)
    expect(await saveRecord(plans[0])).toMatchObject({ ID: 7, Subtype: 'Bronze', StateLookupId: 4 })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, date, 'Tracker')
  })

  it('does not guess between Bronze and Silver', () => {
    const rows = [award, { ...award, ID: 8, Subtype: 'Silver' }]
    expect(prepareBulkRecords([10], { type: 'DofE', state: 'Approve', date }, rows, states)).toContain('multiple')
  })
})

describe('consent collector compatibility', () => {
  it('returns a UK calendar day in the batch and keeps the submitted timestamp on write', async () => {
    const rows = [record(1, 11, 'Accept')]
    const values = { profileId: 10, type: 'Photo Consent' as const, state: 'Accept', date: '2026-07-01T23:30:00Z' }
    expect(await saveConsentAnswer(rows, values, 'Eventbrite')).toBe('created')
    expect(rows[1].Date).toBe('2026-07-02')
    expect(recordsRepository.create).toHaveBeenCalledWith({ ProfileLookupId: 10, StateLookupId: 1, Date: values.date })
    expect(await saveConsentAnswer(rows, values, 'Eventbrite')).toBe('unchanged')
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(50, 1, values.date, 'Eventbrite')
    expect(recordsRepository.create).toHaveBeenCalledTimes(1)
    expect(await saveConsentAnswer(rows, { ...values, date }, 'Tracker')).toBe('updated')
    expect(logDecision).toHaveBeenLastCalledWith(50, 1, date, 'Tracker')
    expect(recordsRepository.update).toHaveBeenCalledWith(50, { Date: date })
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
    expect(recordDetails({ ...certificate, type: 'Newsletter Consent' })).toContain('not available')
  })
})
