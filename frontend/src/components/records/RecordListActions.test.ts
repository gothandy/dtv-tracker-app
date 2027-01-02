import { createApp, h, nextTick, reactive } from 'vue'
import { expect, it, vi } from 'vitest'
import type { RecordListItemResponse } from '../../../../types/api-responses'
import { downloadCsv } from '../../utils/listCsv'
import RecordListActions from './RecordListActions.vue'

vi.mock('../../utils/listCsv', () => ({ downloadCsv: vi.fn() }))

it('downloads only visible selected Records, preserving separate rows and stored values', async () => {
  const record: RecordListItemResponse = {
    id: 1, profileId: 7, profileName: 'Alice', profileEmail: 'alice@example.org',
    type: 'DofE', stateName: 'Approve', label: 'Participation ends', displayDate: '2027-08-31',
    date: '2026-09-02', start: '2026-09-01', end: '2027-08-31', subtype: 'Bronze', notes: 'A, "B"\nC',
  }
  const props = reactive({
    records: [record, { ...record, id: 2 }, { ...record, id: 3, start: undefined, notes: undefined }],
    selected: [99], allowExport: false,
  })
  const root = document.createElement('div')
  const app = createApp({ render: () => h(RecordListActions, props) })
  app.mount(root)
  const button = () => root.querySelector<HTMLButtonElement>('button[aria-label="Download CSV"]')
  try {
    expect(button()).toBeNull()
    props.allowExport = true
    await nextTick()
    expect(button()?.disabled).toBe(true)
    props.selected.push(3, 1)
    await nextTick()
    button()!.click()
    expect(downloadCsv).toHaveBeenCalledWith(expect.stringMatching(/ Records\.csv$/),
      ['Name', 'Email', 'Type', 'State', 'Date', 'Start', 'End', 'Subtype', 'Notes'],
      [
        ['Alice', 'alice@example.org', 'DofE', 'Approve', '2026-09-02', '2026-09-01', '2027-08-31', 'Bronze', record.notes],
        ['Alice', 'alice@example.org', 'DofE', 'Approve', '2026-09-02', '', '2027-08-31', 'Bronze', ''],
      ])
  } finally {
    app.unmount()
  }
})
