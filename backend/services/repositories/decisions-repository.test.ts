import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../config', () => ({
  sharePoint: {
    siteUrl: 'https://example.test/sites/preview',
    lists: { decisions: 'audit', records: 'records', states: 'states' },
  },
}))
vi.mock('../sharepoint-client', () => ({
  sharePointClient: { getListColumns: vi.fn(), createListItem: vi.fn() },
}))
vi.mock('./records-repository', () => ({ recordsRepository: { create: vi.fn(), update: vi.fn() } }))
vi.mock('./states-repository', () => ({ statesRepository: { getStates: vi.fn() } }))

import { sharePoint } from '../../config'
import { sharePointClient } from '../sharepoint-client'
import { recordsRepository } from './records-repository'
import { prepareRecordSave, saveRecord } from '../record-writer'
import { checkDecisionsList, logDecision, retryDecision } from './decisions-repository'

const columns = [
  { name: 'Title', enforceUniqueValues: true },
  { name: 'Record', lookup: { listId: 'RECORDS' } },
  { name: 'State', lookup: { listId: 'states' } },
  { name: 'Date', dateTime: { format: 'dateTime' } },
  { name: 'Source', text: {} },
]
const date = '2026-05-06'
const fields = { RecordLookupId: 37, StateLookupId: 8, Date: date, Source: 'Tracker' }
const create = vi.mocked(sharePointClient.createListItem)
const schema = vi.mocked(sharePointClient.getListColumns)

beforeEach(() => {
  vi.clearAllMocks()
  schema.mockResolvedValue(columns)
  create.mockResolvedValue(91)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Decisions audit', () => {
  it('keeps genuine same-day confirmations separate, including when all four facts match', async () => {
    await logDecision(37, 8, date, 'Tracker')
    await logDecision(37, 8, date, 'Tracker')
    expect(create).toHaveBeenCalledTimes(2)
    expect(create).toHaveBeenCalledWith('audit', { ...fields, Title: expect.any(String) }, ['Date'])
    expect(create.mock.calls[0][1].Title).not.toBe(create.mock.calls[1][1].Title)
  })

  it('keeps the submitted instant and Eventbrite source', async () => {
    const instant = '2026-07-01T23:30:00.000Z'
    await logDecision(37, 8, instant, 'Eventbrite')
    expect(create).toHaveBeenCalledWith('audit', { ...fields, Title: expect.any(String), Date: instant, Source: 'Eventbrite' }, ['Date'])
  })

  it('returns the saved Record and can retry just its original snapshot after an audit outage', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    schema.mockRejectedValueOnce(new Error('Unavailable'))
    vi.mocked(recordsRepository.create).mockResolvedValue(37)
    const plan = prepareRecordSave({ intent: 'add', profileId: 72 },
      { type: 'Photo Consent', state: 'Accept', date, notes: 'private@example.test' },
      [{ id: 8, type: 'Photo Consent', name: 'Accept' }])
    if (typeof plan === 'string') throw new Error(plan)
    const saved = await saveRecord(plan)
    expect(saved.ID).toBe(37)
    expect(create).not.toHaveBeenCalled()
    const retry = log.mock.calls.find(([label]) => label === '[Decisions] Retry:')![1]
    expect(JSON.parse(retry)).toEqual({ site: sharePoint.siteUrl, Title: expect.any(String), ...fields })
    saved.Date = '2026-07-02'
    await expect(retryDecision(retry)).resolves.toBe(91)
    expect(schema).toHaveBeenLastCalledWith('audit', { fresh: true })
    expect(create).toHaveBeenCalledExactlyOnceWith('audit', { ...fields, Title: JSON.parse(retry).Title }, ['Date'])
    expect(recordsRepository.create).toHaveBeenCalledTimes(1)
    expect(recordsRepository.update).not.toHaveBeenCalled()
  })

  it('reuses the unique Title after a lost response, even if retried twice', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const entries = new Set<string>()
    create.mockImplementation(async (_, row) => {
      if (entries.has(row.Title)) throw new Error('Duplicate Title')
      entries.add(row.Title)
      throw new Error('Lost response after commit')
    })
    await logDecision(37, 8, date, 'Tracker')
    const retry = log.mock.calls.find(([label]) => label === '[Decisions] Retry:')![1]
    await expect(retryDecision(retry)).rejects.toThrow('Duplicate Title')
    await expect(retryDecision(retry)).rejects.toThrow('Duplicate Title')
    expect(entries.size).toBe(1)
    expect(create.mock.calls.map(([, row]) => row.Title)).toEqual(Array(3).fill(JSON.parse(retry).Title))
  })

  it('bounds the wait for an audit request that never returns', async () => {
    vi.useFakeTimers()
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    create.mockReturnValueOnce(new Promise<number>(() => {}))
    const result = logDecision(37, 8, date, 'Tracker')
    await vi.advanceTimersByTimeAsync(10_000)
    await expect(result).resolves.toBeUndefined()
    expect(log).toHaveBeenCalledWith('[Decisions] Retry:', expect.stringContaining(create.mock.calls[0][1].Title))
  })

  it('refuses a wrong site, invalid payload or an unsafe retry', async () => {
    const row = { site: sharePoint.siteUrl, Title: 'fcd37d2c-f22b-45e5-8027-2a718cc2f590', ...fields }
    await expect(retryDecision(JSON.stringify({ ...row, site: 'https://example.test/other' }))).rejects.toThrow('different')
    await expect(retryDecision(JSON.stringify({ ...row, Source: 'Edit' }))).rejects.toThrow('Invalid')
    schema.mockResolvedValueOnce(columns.slice(1))
    await expect(retryDecision(JSON.stringify(row))).rejects.toThrow('unique')
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects a lookup pointing to a different list', async () => {
    schema.mockResolvedValueOnce(columns.map(c => c.name === 'Record' ? { ...c, lookup: { listId: 'other' } } : c))
    await expect(checkDecisionsList()).rejects.toThrow('lookup')
    expect(create).not.toHaveBeenCalled()
  })
})
