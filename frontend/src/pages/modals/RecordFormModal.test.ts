import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import { ukToday } from '../../../../types/uk-date'
import RecordFormModal from './RecordFormModal.vue'

it('keeps the selected item, confirms a new decision and preserves the date for corrections', async () => {
  const root = document.createElement('div')
  const save = vi.fn()
  const type = 'Charity Membership'
  const record = { id: 7, type, stateName: 'Invite', date: '2025-02-01', label: 'Invited' }
  const states = [{ id: 1, type, name: 'Invite' }, { id: 2, type, name: 'Accept' }]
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
    await select('Accept')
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
    await select('Accept')
    date.value = '2025-03-05'
    date.dispatchEvent(new Event('input'))
    saveButtons()[0].click()
    await nextTick()
    saveButtons()[1].click()
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({
      intent: 'decision', state: 'Accept', date: '2025-03-05'
    }))
    expect(save).toHaveBeenCalledTimes(2)
  } finally {
    app.unmount()
  }
})
