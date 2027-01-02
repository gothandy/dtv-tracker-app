<template>
  <DefaultLayout>
    <h1 class="sr-only">Entries</h1>
    <PageHeader>Entries</PageHeader>
    <EntryListFilter
      :entries="store.entries"
      @fetch="onFetch"
      @filtered="filtered = $event"
      @filter-change="currentFilter = $event"
    />
    <EntryListActions
      :entries="filtered"
      :selected="selected"
      :cancel-working="cancelWorking"
      @cancel-selected="onCancelSelected"
    />
    <EntryListResults
      :entries="filtered"
      :loading="store.loading"
      :error="store.error"
      :selected="selected"
      allow-select
      allow-edit
      @update:selected="selected = $event"
      @edit-entry="onEditEntry"
    />

    <EntryBulkCancelModal
      v-if="showCancelModal"
      :count="cancelConfirmCount"
      :working="cancelWorking"
      :error="cancelError"
      @close="dismissCancelModal"
      @confirm="executeCancelSelected"
    />

    <EntryEditModal
      v-if="editingEntry"
      :entry="editingEntry"
      :can-cancel="viewer.can('cancelEntries')"
      :can-delete="viewer.can('deleteEntries')"
      :profile-click="editingEntry.profile.slug ? () => router.push(profilePath(editingEntry!.profile.slug!)) : undefined"
      :session-click="() => router.push(sessionPath(editingEntry!.session.groupKey, editingEntry!.session.date))"
      :session-adults="sessionAdults"
      :working="editWorking"
      :error="editError"
      @close="closeEditModal"
      @save="onSave"
      @delete="onDelete"
    />
  </DefaultLayout>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useEntryListStore } from '../stores/entryList'
import { useViewer } from '../composables/useViewer'
import type { EntryListItemResponse } from '../../../types/api-responses'
import type { EntryItem } from '../types/entry'
import type { EntryFilterParams, EntryServerFilterParams } from '../components/entries/EntryListFilter.vue'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import PageHeader from '../components/PageHeader.vue'
import EntryListFilter from '../components/entries/EntryListFilter.vue'
import EntryListActions from '../components/entries/EntryListActions.vue'
import EntryListResults from '../components/entries/EntryListResults.vue'
import EntryEditModal from './modals/EntryEditModal.vue'
import EntryBulkCancelModal from './modals/EntryBulkCancelModal.vue'
import { profilePath, sessionPath } from '../router/index'
import { fetchSessionAdults } from '../utils/fetchSessionAdults'
import { matchesEntryQualityFilter } from '../utils/entryQuality'
import { pruneSelectionToVisible, visibleSelected } from '../utils/listSelection'

type EditData = { checkedIn: boolean; count: number; hours: number; notes: string; accompanyingAdultId: number | null; labels: string[]; cancelled: boolean; eventbriteAttendeeId: string | null }

const store = useEntryListStore()
const router = useRouter()
const viewer = useViewer()

const selected = ref<number[]>([])
const filtered = ref<EntryListItemResponse[]>([])
const editingEntry = ref<EntryItem | null>(null)
const sessionAdults = ref<{ id: number; name: string }[]>([])
const editWorking = ref(false)
const editError = ref<string | undefined>()
const showCancelModal = ref(false)
const cancelConfirmCount = ref(0)
const cancelWorking = ref(false)
const cancelError = ref<string | undefined>()
const currentFilter = ref<EntryFilterParams>({
  q: '',
  fy: 'future',
  accompanyingAdult: '',
  cancelled: 'false',
  entryQuality: '',
})

watch(filtered, list => {
  const pruned = pruneSelectionToVisible(selected.value, list)
  if (pruned.length !== selected.value.length) selected.value = pruned
})

function onFetch(params: EntryServerFilterParams) {
  store.fetch({
    q: params.q,
    fy: params.fy,
    accompanyingAdult: params.accompanyingAdult,
    cancelled: params.cancelled,
    profileId: params.profileId,
  })
}

function entryStillVisible(entry: EntryListItemResponse, filter: EntryFilterParams): boolean {
  if (filter.q && !(entry.notes ?? '').toLowerCase().includes(filter.q.toLowerCase())) return false
  if (filter.accompanyingAdult === 'empty' && entry.hasAccompanyingAdult) return false
  if (filter.accompanyingAdult === 'notempty' && !entry.hasAccompanyingAdult) return false
  if (filter.cancelled === 'false' && entry.cancelled) return false
  if (filter.cancelled === 'true' && !entry.cancelled) return false
  if (!matchesEntryQualityFilter(entry, filter.entryQuality)) return false
  return true
}

function mapToEntryItem(e: EntryListItemResponse): EntryItem {
  return {
    id: e.id,
    profileId: e.profileId,
    checkedIn: e.checkedIn,
    hours: e.hours,
    count: e.count,
    notes: e.notes,
    accompanyingAdultId: e.accompanyingAdultId,
    cancelled: e.cancelled,
    labels: e.labels,
    isNew: e.isNew,
    eventbriteAttendeeId: e.eventbriteAttendeeId,
    profile: {
      name: e.volunteerName ?? 'Unknown',
      slug: e.volunteerSlug,
      isMember: e.isMember ?? false,
      cardStatus: e.cardStatus,
      noPhoto: e.noPhoto,
      isFirstAiderAvailable: e.isFirstAiderAvailable,
      isDofE: e.isDofE,
      isGroup: e.isGroup,
      hasProfileWarning: e.hasProfileWarning,
    },
    session: {
      groupKey: e.groupKey,
      groupName: e.groupName,
      date: e.date,
    },
  }
}

async function onEditEntry(e: EntryListItemResponse) {
  editingEntry.value = mapToEntryItem(e)
  sessionAdults.value = await fetchSessionAdults(e.groupKey, e.date)
}

function closeEditModal() {
  editingEntry.value = null
  sessionAdults.value = []
  editWorking.value = false
  editError.value = undefined
}

async function onSave(data: EditData) {
  if (!editingEntry.value) return
  editWorking.value = true
  editError.value = undefined
  try {
    const res = await fetch(`/api/entries/${editingEntry.value.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!res.ok) throw new Error(`Save failed (${res.status})`)
    const idx = store.entries.findIndex(e => e.id === editingEntry.value!.id)
    if (idx !== -1) {
      const stored = store.entries[idx]
      stored.checkedIn = data.checkedIn
      stored.hours = data.hours
      stored.count = data.count
      stored.notes = data.notes
      stored.accompanyingAdultId = data.accompanyingAdultId ?? undefined
      stored.hasAccompanyingAdult = data.accompanyingAdultId !== null
      stored.labels = data.labels
      stored.eventbriteAttendeeId = data.eventbriteAttendeeId ?? undefined
      stored.cancelled = data.cancelled ? (stored.cancelled || new Date().toISOString()) : undefined
      if (!entryStillVisible(stored, currentFilter.value)) {
        store.entries.splice(idx, 1)
        selected.value = selected.value.filter(id => id !== editingEntry.value!.id)
      }
    }
    closeEditModal()
  } catch (e) {
    console.error('[EntriesPage] save failed', e)
    editError.value = 'Failed to save — please try again'
    editWorking.value = false
  }
}

function onCancelSelected() {
  const toCancel = visibleSelected(selected.value, filtered.value).filter(e => !e.cancelled)
  if (!toCancel.length) return
  cancelConfirmCount.value = toCancel.length
  cancelError.value = undefined
  showCancelModal.value = true
}

function dismissCancelModal() {
  if (cancelWorking.value) return
  showCancelModal.value = false
  cancelError.value = undefined
}

async function executeCancelSelected() {
  const toCancel = visibleSelected(selected.value, filtered.value).filter(e => !e.cancelled)
  if (!toCancel.length) {
    dismissCancelModal()
    return
  }
  cancelWorking.value = true
  cancelError.value = undefined
  let succeeded = false
  try {
    await Promise.all(
      toCancel.map(e =>
        fetch(`/api/entries/${e.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cancelled: true }),
        }).then(res => {
          if (!res.ok) throw new Error(`Cancel failed (${res.status})`)
        }),
      ),
    )
    const cancelledAt = new Date().toISOString()
    for (const e of toCancel) {
      const stored = store.entries.find(s => s.id === e.id)
      if (!stored) continue
      stored.cancelled = stored.cancelled || cancelledAt
      if (!entryStillVisible(stored, currentFilter.value)) {
        const idx = store.entries.findIndex(s => s.id === e.id)
        if (idx >= 0) store.entries.splice(idx, 1)
      }
    }
    selected.value = pruneSelectionToVisible(selected.value, filtered.value).filter(id =>
      store.entries.some(e => e.id === id),
    )
    succeeded = true
  } catch (e) {
    console.error('[EntriesPage] executeCancelSelected failed', e)
    cancelError.value = 'Failed to cancel — please try again'
  } finally {
    cancelWorking.value = false
    if (succeeded) {
      showCancelModal.value = false
      cancelError.value = undefined
    }
  }
}

async function onDelete() {
  if (!editingEntry.value) return
  editWorking.value = true
  editError.value = undefined
  const id = editingEntry.value.id
  try {
    const res = await fetch(`/api/entries/${id}`, { method: 'DELETE' })
    if (!res.ok) throw new Error(`Delete failed (${res.status})`)
    const idx = store.entries.findIndex(e => e.id === id)
    if (idx >= 0) store.entries.splice(idx, 1)
    selected.value = selected.value.filter(sid => sid !== id)
    closeEditModal()
  } catch (e) {
    console.error('[EntriesPage] delete failed', e)
    editError.value = 'Failed to delete — please try again'
    editWorking.value = false
  }
}
</script>
