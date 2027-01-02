import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('./repositories/records-repository', () => ({
  recordsRepository: { create: vi.fn(), update: vi.fn(), getByProfile: vi.fn() },
}))
vi.mock('./repositories/states-repository', () => ({
  statesRepository: { getStates: vi.fn() },
}))
vi.mock('./repositories/decisions-repository', () => ({ logDecision: vi.fn() }))

vi.mock('./repositories/profiles-repository', () => ({ profilesRepository: { create: vi.fn(), updateFields: vi.fn() } }))
import { profilesRepository } from './repositories/profiles-repository'
import { logDecision } from './repositories/decisions-repository'
import { recordsRepository } from './repositories/records-repository'
import { statesRepository } from './repositories/states-repository'
import { applyConsentSubmissions, matchConsentSubmissions, upsertConsentRecords } from './eventbrite-sync'
import { collectConsent } from './collect-consent'
import { validateConsentForm, consentEmails } from './consent'
import { prepareConsentSave, prepareRecordSave, prepareRecordEdit, prepareBulkRecords, saveRecord, saveEventbriteConsent, recordDetails } from './record-writer'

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
const period = { start: '2026-09-01', end: '2027-08-31' }
const award = {
  ...record(7, 10, 'Request'), StateLookupId: 3,
  Subtype: 'Bronze', Notes: '12345',
}
function valid<T>(result: T | string): T {
  if (typeof result === 'string') throw new Error(result)
  return result
}

describe('Tracker consent', () => {
  const email = 'test@example.org'
  const body = { type: 'Photo Consent', state: 'Accept', notes: email, subtype: 'v1.0', date }
  const open = { ...record(11, 10, 'Accept'), Start: '2025-01-01', Notes: email, Subtype: 'v1.0' }
  it('preserves the start when refreshing and closes on withdrawal without reopening', () => {
    expect(valid(prepareConsentSave(10, body, [], states)).fields).toEqual({ Notes: email, Subtype: 'v1.0', Start: date })
    expect(valid(prepareConsentSave(10, body, [open], states)).fields).toEqual({ Date: date })
    const decline = { ...body, state: 'Decline' }
    expect(valid(prepareConsentSave(10, decline, [open], states)).fields).toEqual({ StateLookupId: 2, Date: date, End: date })
    expect(valid(prepareConsentSave(10, decline, [], states)).fields).toEqual({ Notes: email, Subtype: 'v1.0' })
    const closed = { ...open, State: states[1], Date: date, End: date }
    expect(valid(prepareConsentSave(10, body, [closed], states)).intent).toBe('add')
    expect(prepareRecordEdit(closed, { state: 'Accept', date }, states)).toContain('closed')
  })
  it('preserves earlier agreements when email or terms change and refuses an older response', () => {
    for (const prior of [{ ...open, Notes: 'other@example.org' }, { ...open, Subtype: 'earlier' }]) {
      expect(valid(prepareConsentSave(10, body, [prior], states)).intent).toBe('add')
    }
    expect(prepareConsentSave(10, { ...body, date: '2024-12-31' }, [open], states)).toContain('predates')
  })
  it('uses only verified self-service addresses and refuses ambiguous bulk consent', () => {
    const user = { role: 'selfservice', email } as Parameters<typeof consentEmails>[0]
    const other = 'other@example.org'
    const addresses = consentEmails(user, other + ', TEST@example.org')
    expect(addresses).toEqual([email])
    const form = { privacyConsent: true, photoConsent: false, terms: 'v1.0', email }
    expect(validateConsentForm(form, addresses)).toEqual({ email, terms: 'v1.0', photo: false })
    expect(validateConsentForm({ ...form, email: other }, addresses)).toContain('Choose')
    expect(validateConsentForm({ ...form, terms: 'old' }, addresses)).toContain('terms')
    expect(prepareBulkRecords([10], body, [], states, new Map([[10, [email, other]]]))).toContain('individually')
    expect(valid(prepareBulkRecords([10], body, [open], states, new Map([[10, addresses]])))[0].fields).toEqual({ Date: date })
  })
  it('resumes the second answer after failure, ignores retries and audits fresh same-day submissions', async () => {
    const privacy = { id: 6, type: 'Privacy Consent', name: 'Accept' }
    vi.mocked(statesRepository.getStates).mockResolvedValue([...states, privacy])
    vi.mocked(recordsRepository.getByProfile).mockResolvedValue([open, { ...open, ID: 12, State: privacy }])
    vi.mocked(recordsRepository.update).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('retry'))
    const answer = { photo: true, email, terms: 'v1.0' }
    await expect(collectConsent(10, 'first', answer)).rejects.toThrow('retry')
    expect(logDecision).toHaveBeenCalledTimes(1)
    await collectConsent(10, 'first', answer)
    await collectConsent(10, 'first', answer)
    expect(logDecision).toHaveBeenCalledTimes(2)
    expect(await collectConsent(10, 'first', { ...answer, photo: false })).toContain('different answers')
    await collectConsent(10, 'second', answer)
    expect(vi.mocked(logDecision).mock.calls.map(c => [c[0], c[3]])).toEqual([
      [12, 'Tracker'], [11, 'Tracker'], [12, 'Tracker'], [11, 'Tracker'],
    ])
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })
})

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
    const plan = valid(prepareRecordEdit(award, { state: 'Approve', date, ...period }, states))
    expect(plan.intent).toBe('decision')
    const result = await saveRecord(plan)
    expect(result).toMatchObject({ ...award, StateLookupId: 4, State: states[3], Date: date })
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { Start: period.start, End: period.end, StateLookupId: 4, Date: date })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, date, 'Tracker')
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })

  it('can correct a mistaken State without changing the original date', async () => {
    const plan = valid(prepareRecordEdit(award, { state: 'Approve', ...period, intent: 'correction' }, states))
    expect(plan.intent).toBe('correction')
    expect((await saveRecord(plan)).Date).toBe(award.Date)
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { Start: period.start, End: period.end, StateLookupId: 4 })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, award.Date, 'Tracker')
  })

  it('treats partial edits as corrections and only patches changed fields', async () => {
    const plan = valid(prepareRecordEdit(award, { notes: '', subtype: 'Bronze' }, states))
    expect(plan.intent).toBe('correction')
    await saveRecord(plan)
    expect(recordsRepository.update).toHaveBeenCalledWith(7, { Notes: '' })
    expect(logDecision).not.toHaveBeenCalled()
  })

  it('corrects certificate details without creating another verification', async () => {
    const cert = { ...record(8, 10, 'Valid', '2026-03-01T10:30:00Z'), End: '2027-03-01' }
    const plan = valid(prepareRecordEdit(cert, {
      date: '2026-03-01', start: '2026-02-01', end: '2027-02-01', subtype: 'Outdoor',
    }, states))
    expect(await saveRecord(plan)).toMatchObject({
      ID: 8, Date: cert.Date, Start: '2026-02-01', End: '2027-02-01', Subtype: 'Outdoor',
    })
    expect(logDecision).not.toHaveBeenCalled()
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

  it('uses the actual instant for a new action on the current UK day and preserves it on correction', async () => {
    vi.useFakeTimers()
    try {
      const instant = '2026-07-01T23:45:00.000Z'
      vi.setSystemTime(new Date(instant))
      const item = { ...award, Date: '2026-07-01T23:10:00Z' }
      const today = '2026-07-02'
      const saved = await saveRecord(valid(prepareRecordEdit(item, { intent: 'decision', date: today }, states)))
      expect(saved.Date).toBe(instant)
      expect(recordsRepository.update).toHaveBeenCalledWith(7, { Date: instant })
      await saveRecord(valid(prepareRecordEdit(saved, { date: today, notes: 'Updated' }, states)))
      expect(recordsRepository.update).toHaveBeenLastCalledWith(7, { Notes: 'Updated' })
      expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 3, instant, 'Tracker')
    } finally {
      vi.useRealTimers()
    }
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
    const plans = valid(prepareBulkRecords([10, '10'], { type: 'DofE', state: 'Approve', date }, [{ ...award, State: states[3], StateLookupId: 4, Start: period.start, End: period.end }], states))
    expect(plans).toHaveLength(1)
    expect(await saveRecord(plans[0])).toMatchObject({ ID: 7, Subtype: 'Bronze', StateLookupId: 4 })
    expect(logDecision).toHaveBeenCalledExactlyOnceWith(7, 4, date, 'Tracker')
  })

  it('does not guess between Bronze and Silver', () => {
    const rows = [award, { ...award, ID: 8, Subtype: 'Silver' }]
    expect(prepareBulkRecords([10], { type: 'DofE', state: 'Approve', date }, rows, states)).toContain('multiple')
  })
})

describe('Eventbrite booking time', () => {
  const booking = { profileId: 10, type: 'Photo Consent', state: 'Accept',
    date: '2026-07-01T23:30:00Z', email: 'test@example.org' } as const
  it('compares instants across UTC midnight and ignores duplicate or older answers after refresh', async () => {
    const rows = [record(1, 11, 'Accept')]
    expect(await saveEventbriteConsent(rows, booking)).toBe('created')
    expect(rows[1]).toMatchObject({ Date: booking.date, Start: '2026-07-02', Subtype: 'v1.0', Notes: booking.email })
    const later = { ...booking, date: '2026-07-02T02:00:00+01:00' }
    expect(await saveEventbriteConsent(rows, later)).toBe('updated')
    expect(recordsRepository.update).toHaveBeenCalledExactlyOnceWith(50, { Date: later.date })
    expect(rows[1].Start).toBe('2026-07-02')
    const reload = [{ ...rows[1], Date: '2026-07-02T01:00:00Z' }]
    expect(await saveEventbriteConsent(reload, later)).toBe('unchanged')
    expect(await saveEventbriteConsent(reload, { ...booking, state: 'Decline' })).toBe('unchanged')
    expect(await saveEventbriteConsent(reload, { ...booking, date: '' })).toBe('unchanged')
    expect(logDecision).toHaveBeenCalledTimes(2)
    expect(logDecision).toHaveBeenLastCalledWith(50, 1, later.date, 'Eventbrite')
  })
  it('closes only a matching agreement and starts a fresh one after withdrawal', async () => {
    const rows = [record(1, 11, 'Accept')]
    await saveEventbriteConsent(rows, booking)
    const decline = { ...booking, state: 'Decline' as const, date: '2026-07-02T15:00:00Z' }
    expect(await saveEventbriteConsent(rows, decline)).toBe('updated')
    expect(rows[1]).toMatchObject({ End: '2026-07-02', Start: '2026-07-02', Date: decline.date, StateLookupId: 2 })
    expect(await saveEventbriteConsent(rows, decline)).toBe('unchanged')
    vi.mocked(recordsRepository.create).mockResolvedValueOnce(51)
    expect(await saveEventbriteConsent(rows, { ...booking, date: '2026-07-02T15:01:00Z' })).toBe('created')
    expect(rows[2].End).toBeUndefined()
    expect(rows[1].End).toBe('2026-07-02')
    expect(logDecision).toHaveBeenCalledTimes(3)
  })
  it('uses the latest instant ahead of ID and keeps the original time on a correction', async () => {
    const latest = { ...record(8, 10, 'Accept', booking.date), Notes: booking.email, Subtype: 'v1.0' }
    const older = { ...latest, ID: 9, Date: '2026-07-01T23:10:00Z' }
    expect(await saveEventbriteConsent([older, latest], { ...booking, date: '2026-07-01T23:20:00Z' })).toBe('unchanged')
    const corrected = valid(prepareRecordEdit(latest, { date: '2026-07-02', notes: 'updated@example.org' }, states))
    expect(corrected.fields).toEqual({ Notes: 'updated@example.org' })
    expect(corrected.date).toBe(booking.date)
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
    const award = { type: 'DofE', state: 'Request', date }
    expect(recordDetails({ ...award, subtype: 'Platinum' })).toBe('Choose a listed value.')
    expect(recordDetails({ ...award, subtype: 'Silver', notes: 'Sample ID' })).toMatchObject({ Subtype: 'Silver', Notes: 'Sample ID' })
    expect(recordDetails({ type: 'Photo Consent', state: 'Accept', date: certificate.date, start: '', end: '', subtype: '' })).toEqual({})
    expect(recordDetails({ ...certificate, type: 'Newsletter Consent' })).toContain('not available')
  })
})

describe('Eventbrite consent import order', () => {
  const privacy = { question_id: '1', question: 'Personal Data Consent', answer: 'accepted' }
  const photo = { question_id: '2', question: 'Photo and Video Consent', answer: 'accepted' }
  const early = {
    id: 'synthetic', created: '2026-07-01T23:30:00Z', profile: { name: 'Test', email: 'test@example.org' },
    order: { email: 'booker@example.org' }, status: 'Attending', checked_in: false, answers: [privacy, photo],
  }
  const late = { ...early, id: 'another', created: '2026-07-02T08:00:00Z', answers: [privacy, { ...photo, answer: 'declined' }] }
  beforeEach(() => {
    vi.mocked(statesRepository.getStates).mockResolvedValue([...states, { id: 6, type: 'Privacy Consent', name: 'Accept' }])
    vi.mocked(recordsRepository.create).mockResolvedValueOnce(51)
  })
  it('handles a partial replay then refreshes Privacy and closes Photo independently', async () => {
    const rows: any[] = []
    expect(await upsertConsentRecords(11, { ...early, answers: [privacy] }, rows)).toEqual({ created: 1, updated: 0 })
    expect(await upsertConsentRecords(11, early, rows)).toEqual({ created: 1, updated: 0 })
    expect(await upsertConsentRecords(11, late, rows)).toEqual({ created: 0, updated: 2 })
    expect(rows[0]).toMatchObject({ Notes: early.profile.email, Start: '2026-07-02', Date: late.created })
    expect(rows[1]).toMatchObject({ End: '2026-07-02', Date: late.created, State: { name: 'Decline' } })
    expect(logDecision).toHaveBeenCalledTimes(4)
  })
  it('creates a missing Profile only once across bookings without any saved Entry', async () => {
    vi.mocked(profilesRepository.create).mockResolvedValue(91)
    const profiles: any[] = []
    const first = await matchConsentSubmissions([early], [], profiles)
    const second = await matchConsentSubmissions([late], [], profiles)
    expect(first.newProfiles).toBe(1)
    expect(second.newProfiles).toBe(0)
    expect(second.submissions[0].profileId).toBe(91)
    expect(profilesRepository.create).toHaveBeenCalledTimes(1)
    expect(recordsRepository.create).not.toHaveBeenCalled()
  })
  it('defers consent until every session is matched and applies bookings chronologically across sessions', async () => {
    const match = (attendee: typeof early) => matchConsentSubmissions([attendee],
      [{ EventbriteAttendeeID: attendee.id, ProfileLookupId: '11' } as any], [])
    const first = await match(late)
    const second = await match(early)
    expect(await matchConsentSubmissions([{ ...early, created: '' }], [], [])).toMatchObject({ submissions: [], unmatched: 1 })
    const link = { EventbriteAttendeeID: early.id, ProfileLookupId: '11' } as any
    expect(await matchConsentSubmissions([early], [link, link], [])).toMatchObject({ submissions: [], unmatched: 1 })
    expect(profilesRepository.create).not.toHaveBeenCalled()
    expect(recordsRepository.create).not.toHaveBeenCalled()
    expect(logDecision).not.toHaveBeenCalled()
    const submissions = [...first.submissions, ...second.submissions]
    const rows: any[] = []
    expect(await applyConsentSubmissions(submissions, rows)).toEqual({ newRecords: 2, updatedRecords: 2 })
    expect(vi.mocked(logDecision).mock.calls.map(call => call[2])).toEqual([early.created, early.created, late.created, late.created])
    expect(rows[1]).toMatchObject({ Start: '2026-07-02', End: '2026-07-02', State: { name: 'Decline' } })
    expect(await applyConsentSubmissions(submissions, rows)).toEqual({ newRecords: 0, updatedRecords: 0 })
    expect(logDecision).toHaveBeenCalledTimes(4)
  })
  it('skips older bookings from other sessions and repeat imports without backfilling Decisions', async () => {
    const rows: any[] = []
    await upsertConsentRecords(11, late, rows)
    for (const booking of [early, late]) {
      expect(await upsertConsentRecords(11, booking, rows)).toEqual({ created: 0, updated: 0 })
    }
    expect(rows[1]).toMatchObject({ Date: late.created, State: { name: 'Decline' } })
    expect(logDecision).toHaveBeenCalledTimes(2)
  })
})

it('preserves the ended membership when inviting someone to rejoin', async () => {
  const type = 'Charity Membership'
  const states = [{ id: 20, type, name: 'End' }, { id: 21, type, name: 'Invite' }]
  const ended = { ...record(5, 10, 'End'), State: states[0], Start: '2024-01-01', End: '2025-01-01' }
  const form = { type, state: 'Invite', date }
  expect(prepareRecordEdit(ended, form, states)).toContain('new Record')
  const [save] = valid(prepareBulkRecords([10], form, [ended], states))
  expect((await saveRecord(save)).ID).toBe(50)
  expect(recordsRepository.update).not.toHaveBeenCalled()
  expect(ended.End).toBe('2025-01-01')
})
