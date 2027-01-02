import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { ukToday } from '../../../../types/uk-date'
import RecordFormModal from './RecordFormModal.vue'

it('keeps the selected item, confirms a new decision and preserves the date for corrections', async () => {
  const root = document.createElement('div')
  const save = vi.fn()
  const type = 'Charity Membership'
  const record = { id: 7, type, stateName: 'Invite', date: '2025-02-01', label: 'Invited' }
  const states = [{ id: 1, type, name: 'Invite' }, { id: 2, type, name: 'Apply' }]
  const app = createApp({ render: () => h(RecordFormModal, { record, states, records: [], onSave: save }) })
  app.mount(root)
  try {
    const state = root.querySelector<HTMLSelectElement>('select[aria-label="State"]')!
    const date = root.querySelector<HTMLInputElement>('input[aria-label="Date"]')!
    const saveButtons = () => Array.from(root.querySelectorAll('button')).filter(b => b.textContent?.trim() === 'Save')
    const select = async (value: string) => {
      state.value = value
      state.dispatchEvent(new Event('change'))
      await nextTick()
    }
    expect(date.value).toBe(record.date)
    await select('Apply')
    expect(date.value).toBe(ukToday())
    saveButtons()[0].click()
    await nextTick()
    expect(save).not.toHaveBeenCalled()
    expect(saveButtons()).toHaveLength(2)
    root.querySelectorAll<HTMLButtonElement>('button[aria-label="Close"]')[1].click()
    await nextTick()
    expect(save).not.toHaveBeenCalled()
    await select('Invite')
    expect(date.value).toBe(record.date)
    const notes = root.querySelector('textarea')!
    notes.value = 'Corrected detail'
    notes.dispatchEvent(new Event('input'))
    saveButtons()[0].click()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      intent: 'correction', state: 'Invite', date: record.date, notes: 'Corrected detail'
    }))
    await select('Apply')
    date.value = '2025-03-05'
    date.dispatchEvent(new Event('input'))
    saveButtons()[0].click()
    await nextTick()
    saveButtons()[1].click()
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({
      intent: 'decision', state: 'Apply', date: '2025-03-05'
    }))
    expect(save).toHaveBeenCalledTimes(2)
  } finally {
    app.unmount()
  }
})

it('keeps a request undated, suggests a cohort on approval and retains it on submission', async () => {
  const root = document.createElement('div')
  const type = 'DofE'
  const states = ['Request', 'Approve', 'Complete', 'Submit'].map((name, id) => ({ type, name, id }))
  const record = { id: 1, type, stateName: 'Request', date: '2025-03-01', label: 'Requested', subtype: 'Silver' }
  const app = createApp({ render: () => h(RecordFormModal, { record, states, records: [] }) })
  app.mount(root)
  try {
    const state = root.querySelector<HTMLSelectElement>('[aria-label="State"]')!
    const dates = () => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="date"]'), input => input.value)
    expect(dates()).toEqual([record.date])
    for (const name of ['Approve', 'Complete', 'Submit', 'Request']) {
      state.value = name
      state.dispatchEvent(new Event('change'))
      await nextTick()
      if (name === 'Request') expect(dates()).toEqual([record.date])
      else expect(dates()).toEqual([ukToday(), expect.stringMatching(/-09-01$/), expect.stringMatching(/-08-31$/)])
    }
  } finally { app.unmount() }
})

it('treats changing an ended membership as a correction and points rejoining staff to Add', async () => {
  const root = document.createElement('div')
  const type = 'Charity Membership'
  const states = ['Admit', 'End'].map((name, id) => ({ type, name, id }))
  const record = { id: 1, type, stateName: 'End', date: '2025-03-01', label: 'Ended', start: '2024-01-01', end: '2025-03-01' }
  const save = vi.fn()
  const app = createApp({ render: () => h(RecordFormModal, { record, states, records: [], onSave: save }) })
  app.mount(root)
  try {
    const state = root.querySelector<HTMLSelectElement>('[aria-label="State"]')!
    state.value = 'Admit'
    state.dispatchEvent(new Event('change'))
    await nextTick()
    const buttons = () => Array.from(root.querySelectorAll('button')).filter(b => b.textContent?.trim() === 'Save')
    buttons()[0].click()
    await nextTick()
    expect(root.textContent).toContain('rejoining')
    buttons()[1].click()
    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      intent: 'correction', date: record.date, state: 'Admit', start: record.start, end: '',
    }))
  } finally { app.unmount() }
})
