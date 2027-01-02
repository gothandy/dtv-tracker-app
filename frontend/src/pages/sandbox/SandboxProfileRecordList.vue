<template>
  <DefaultLayout>
    <div class="sandbox">

      <SandboxBackLink />
      <h1>Records</h1>
      <p class="note">Sample records for Alice Bowen. Edits affect both views on this page. Reload to reset.</p>

      <h2>Admin — consent link, add, edit</h2>
      <div class="demo">
        <ProfileRecordList
          :records="mockRecords"
          :profile-id="1"
          profile-slug="alice-bowen-1"
          :show-consent-link="true"
          :allow-edit="true"
          :states="mockStates"
          ref="adminRef"
          @add-record="onAddRecord"
          @save-record="onSaveRecord"
          @delete-record="onDeleteRecord"
        />
      </div>

      <h2>Records list</h2>
      <div class="demo">
        <RecordListFilter :records="mockRecords" @filtered="filtered = $event" />
        <RecordListActions :records="filtered" :selected="selected" allow-export />
        <RecordListResults
          :records="filtered"
          :loading="false"
          :error="null"
          :selected="selected"
          allow-select
          allow-edit
          @update:selected="selected = $event"
          @edit-record="editing = $event"
        />
        <RecordFormModal
          :records="mockRecords"
          v-if="editing"
          :record="editing"
          :title="editing.profileName"
          :states="mockStates"
          :working="false"
          @close="editing = null"
          @save="onSaveRecord(editing.id, $event)"
          @delete="onDeleteRecord(editing.id)"
        />
      </div>

      <h2>Check-In — consent link, no add/edit</h2>
      <div class="demo">
        <ProfileRecordList
          :records="mockRecords"
          :profile-id="1"
          profile-slug="alice-bowen-1"
          :show-consent-link="true"
          :states="mockStates"
        />
      </div>

      <h2>Self-Service — consent link, no add/edit</h2>
      <div class="demo">
        <ProfileRecordList
          :records="mockRecords"
          :profile-id="1"
          profile-slug="alice-bowen-1"
          :show-consent-link="true"
          :states="mockStates"
        />
      </div>

      <h2>Read-Only — no actions</h2>
      <div class="demo">
        <ProfileRecordList
          :records="mockRecords"
          :profile-id="1"
          profile-slug="alice-bowen-1"
          :states="mockStates"
        />
      </div>

      <h2>Empty state</h2>
      <div class="demo">
        <ProfileRecordList
          :records="[]"
          :profile-id="1"
          profile-slug="alice-bowen-1"
          :show-consent-link="true"
          :allow-edit="false"
          :states="mockStates"
        />
      </div>

      <h2>Event log</h2>
      <div class="event-log">
        <div v-if="!events.length" class="event-log-empty">No events yet.</div>
        <div v-for="(e, i) in events" :key="i">{{ e }}</div>
      </div>

    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import '../../styles/sandbox.css'
import { ref, watch } from 'vue'
import RecordListFilter from '../../components/records/RecordListFilter.vue'
import RecordListResults from '../../components/records/RecordListResults.vue'
import RecordListActions from '../../components/records/RecordListActions.vue'
import RecordFormModal from '../modals/RecordFormModal.vue'
import type { RecordListItemResponse } from '../../../../types/api-responses'
import { pruneSelectionToVisible } from '../../utils/listSelection'
import { usePageTitle } from '../../composables/usePageTitle'
import DefaultLayout from '../../layouts/DefaultLayout.vue'
import SandboxBackLink from './SandboxBackLink.vue'
import ProfileRecordList from '../../components/profiles/ProfileRecordList.vue'
import type { RecordFormValues, RecordEditValues } from '../../../../types/record-form'
import { sampleStates as mockStates } from '../../../../types/sample-record-states'
import { recordDisplay } from '../../../../types/record-state'
import { ukToday } from '../../../../types/uk-date'

usePageTitle('Sandbox')

const adminRef = ref<InstanceType<typeof ProfileRecordList> | null>(null)
const events = ref<string[]>([])

function log(msg: string) {
  events.value.unshift(msg)
}

function onAddRecord(payload: RecordFormValues) {
  log(`addRecord → ${JSON.stringify(payload)}`)
  const state = mockStates.find(s => s.type === payload.type && s.name === payload.state)!
  mockRecords.value.push({
    id: nextId++, profileId: 1, profileName: 'Alice Bowen', profileEmail: 'alice@example.org', type: payload.type, date: payload.date,
    start: payload.start, end: payload.end, subtype: payload.subtype, notes: payload.notes,
    stateId: state.id, stateName: state.name, ...recordDisplay(state, payload.end, ukToday()),
  })
  adminRef.value?.onAddSuccess()
}

function onSaveRecord(id: number, payload: RecordEditValues) {
  log(`saveRecord id=${id} → ${JSON.stringify(payload)}`)
  const record = mockRecords.value.find(r => r.id === id)!
  const state = mockStates.find(s => s.type === record.type && s.name === payload.state)!
  Object.assign(record, {
    start: payload.start, end: payload.end, subtype: payload.subtype,
    date: payload.date, notes: payload.notes, stateId: state.id, stateName: state.name,
    ...recordDisplay(state, payload.end, ukToday()),
  })
  editing.value = null
  adminRef.value?.onSaveSuccess()
}

function onDeleteRecord(id: number) {
  log(`deleteRecord id=${id}`)
  mockRecords.value = mockRecords.value.filter(r => r.id !== id)
  editing.value = null
  adminRef.value?.onDeleteSuccess()
}

const year = Number(ukToday().slice(0, 4)) - (ukToday().slice(5, 7) < '04' ? 1 : 0)
const valid = { date: year + '-04-01', start: year + '-04-01', end: (year + 1) + '-03-31' }
const mockRecords = ref<RecordListItemResponse[]>([
  { type: 'Privacy Consent', stateName: 'Accept', date: '2025-09-01', subtype: 'v1.0', notes: 'alice@example.org' },
  { type: 'Photo Consent', stateName: 'Decline', date: '2025-09-01', subtype: 'v1.0', notes: 'alice@example.org' },
  { type: 'Charity Membership', stateName: 'End', date: '2023-04-01', start: '2021-04-01', end: '2023-04-01' },
  { type: 'Charity Membership', stateName: 'Admit', date: '2024-04-01', start: '2024-04-01' },
  { type: 'Discount Card', stateName: 'Valid', ...valid },
  { type: 'Discount Card', stateName: 'Ready', date: ukToday() },
  { type: 'Parking Permit', stateName: 'Valid', ...valid, notes: 'AB12 CDE' },
  { type: 'Parking Permit', stateName: 'Submit', date: ukToday(), notes: 'AB12 CDE\nXY34 ZZZ' },
  { type: 'Bike Park Wales', stateName: 'Accept', date: '2026-11-02', notes: 'Example pass 42' },
  { type: 'First Aid Certificate', stateName: 'Valid', date: '2022-05-10', end: '2025-05-10', subtype: 'Outdoor First Aid' },
  { type: 'First Aid Certificate', stateName: 'Valid', date: '2024-08-22', start: '2024-08-22', end: '2027-08-22', subtype: 'First Aid at Work' },
  { type: 'DofE', stateName: 'Submit', date: '2026-06-01', start: '2025-09-01', end: '2026-08-31', subtype: 'Bronze' },
  { type: 'DofE', stateName: 'Approve', date: '2026-09-01', start: '2026-09-01', end: '2027-08-31', subtype: 'Silver', notes: 'Example ID' },
].map((r, i) => {
  const state = mockStates.find(s => s.type === r.type && s.name === r.stateName)!
  return { id: i + 1, profileId: 1, profileName: 'Alice Bowen', profileEmail: 'alice@example.org', stateId: state.id, ...r, ...recordDisplay(state, r.end, ukToday()) }
}))
let nextId = mockRecords.value.length + 1
const filtered = ref<RecordListItemResponse[]>([])
const selected = ref<number[]>([])
const editing = ref<RecordListItemResponse | null>(null)
watch(filtered, list => { selected.value = pruneSelectionToVisible(selected.value, list) })
</script>
