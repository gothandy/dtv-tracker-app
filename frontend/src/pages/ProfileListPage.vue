<template>
  <DefaultLayout>
    <h1 class="sr-only">Profiles</h1>
    <PageHeader>Profiles</PageHeader>
    <ProfileListFilter
      :profiles="store.profiles"
      :financial-years="store.financialYears"
      :loading="store.loading"
      :groups="groupsStore.groups"
      @filtered="filtered = $event"
      @filters-change="onFiltersChange"
    />
    <ProfileListActions
      :filtered-profiles="filtered"
      :selected="selected"
      :can-bulk-edit="profile.isAdmin"
      :fy="fy"
      @add-records="showBulkModal = true"
      @add-entries="onAddEntries"
      @send-email="openEmail"
      @add-profile="showAddProfile = true"
      @update:selected="selected = $event"
    />
    <ProfileListResults
      :profiles="filtered"
      :loading="store.loading"
      :error="store.error"
      :selected="selected"
      :can-select="profile.isAdmin"
      :fy="fy"
      @update:selected="selected = $event"
    />

    <ProfileAddModal
      v-if="showAddProfile"
      :working="addProfileWorking"
      :error="addProfileError"
      @close="showAddProfile = false"
      @add="onAddProfile"
    />

    <ProfileBulkRecordsModal
      v-if="showBulkModal"
      :count="individualSelectedCount"
      :states="recordStates"
      :working="bulkWorking"
      :error="bulkError"
      @close="showBulkModal = false"
      @save="onBulkSave"
    />

    <ProfileBulkEmailModal
      v-if="showEmailModal"
      :count="emailableSelectedCount"
      :templates="emailTemplates"
      :templates-loading="emailTemplatesLoading"
      :templates-error="emailTemplatesError"
      :working="emailWorking"
      :error="emailError"
      @close="showEmailModal = false"
      @send="onBulkEmail"
    />

    <ProfileBulkEntriesModal
      v-if="showEntriesModal"
      :count="individualSelectedCount"
      :session-options="bulkEntrySessionOptions"
      :sessions-loading="sessionsStore.loading"
      :sessions-error="sessionsStore.error ?? undefined"
      :working="entriesWorking"
      :error="entriesError"
      @close="showEntriesModal = false"
      @save="onBulkEntries"
    />
  </DefaultLayout>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import PageHeader from '../components/PageHeader.vue'
import ProfileListFilter from '../components/profiles/ProfileListFilter.vue'
import ProfileListActions from '../components/profiles/ProfileListActions.vue'
import ProfileListResults from '../components/profiles/ProfileListResults.vue'
import ProfileBulkRecordsModal from './modals/ProfileBulkRecordsModal.vue'
import type { BulkRecordPayload } from './modals/ProfileBulkRecordsModal.vue'
import { apiErrorMessage } from '../utils/api-error'
import ProfileBulkEmailModal from './modals/ProfileBulkEmailModal.vue'
import type { BulkEmailPayload } from './modals/ProfileBulkEmailModal.vue'
import ProfileBulkEntriesModal from './modals/ProfileBulkEntriesModal.vue'
import type { BulkEntriesPayload } from './modals/ProfileBulkEntriesModal.vue'
import ProfileAddModal from './modals/ProfileAddModal.vue'
import type { AddProfilePayload } from './modals/ProfileAddModal.vue'
import { usePageTitle } from '../composables/usePageTitle'
import { useViewer } from '../composables/useViewer'
import { useProfileListStore } from '../stores/profileList'
import { useGroupListStore } from '../stores/groupList'
import { useSessionListStore } from '../stores/sessionList'
import { bulkEntrySessionOptions as buildBulkEntrySessionOptions } from '../utils/bulkEntrySessionOptions'
import { useRouter } from 'vue-router'
import { profilePath } from '../router'
import type { ProfileResponse, TemplateResponse } from '../../../types/api-responses'
import type { RecordState } from '../../../types/record-state'
import { pruneSelectionToVisible, visibleSelected } from '../utils/listSelection'

usePageTitle('Profiles')

const profile = useViewer()
const router = useRouter()
const store = useProfileListStore()
const groupsStore = useGroupListStore()
const sessionsStore = useSessionListStore()

const fy = ref('future')
const group = ref('')
const filtered = ref<ProfileResponse[]>([])
const selected = ref<number[]>([])
const showBulkModal = ref(false)
const bulkWorking = ref(false)
const bulkError = ref('')
const showEmailModal = ref(false)
const emailTemplates = ref<TemplateResponse[]>([])
const emailTemplatesLoading = ref(false)
const emailTemplatesError = ref('')
const emailWorking = ref(false)
const emailError = ref('')
const showEntriesModal = ref(false)
const entriesWorking = ref(false)
const entriesError = ref('')
const showAddProfile = ref(false)
const addProfileWorking = ref(false)
const addProfileError = ref('')
const recordStates = ref<RecordState[]>([])

watch(filtered, list => {
  const pruned = pruneSelectionToVisible(selected.value, list)
  if (pruned.length !== selected.value.length) selected.value = pruned
})

const individualSelectedCount = computed(() =>
  visibleSelected(selected.value, filtered.value).filter(p => !p.isGroup).length,
)

const emailableSelectedCount = computed(() =>
  visibleSelected(selected.value, filtered.value).filter(p => !p.isGroup && !!p.email?.trim()).length,
)

const bulkEntrySessionOptions = computed(() => buildBulkEntrySessionOptions(sessionsStore.sessions))

function onAddEntries() {
  showEntriesModal.value = true
  sessionsStore.fetch()
}

function onFiltersChange({ fy: newFy, group: newGroup }: { fy: string; group: string }) {
  fy.value = newFy
  group.value = newGroup
  store.fetch(newFy, newGroup)
}

async function onBulkSave(payload: BulkRecordPayload) {
  bulkWorking.value = true
  bulkError.value = ''
  try {
    const individualIds = visibleSelected(selected.value, filtered.value)
      .filter(p => !p.isGroup)
      .map(p => p.id)
    const res = await fetch('/api/records/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileIds: individualIds, ...payload }),
    })
    if (!res.ok) throw new Error(await apiErrorMessage(res, 'Failed to add Records.'))
    showBulkModal.value = false
    selected.value = []
    await store.fetch(fy.value, group.value)
  } catch (e) {
    bulkError.value = e instanceof Error ? e.message : 'An error occurred'
    console.error('[ProfileListPage] onBulkSave', e)
  } finally {
    bulkWorking.value = false
  }
}

async function onBulkEntries(payload: BulkEntriesPayload) {
  entriesWorking.value = true
  entriesError.value = ''
  try {
    const profileIds = visibleSelected(selected.value, filtered.value)
      .filter(p => !p.isGroup)
      .map(p => p.id)
    const res = await fetch('/api/entries/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileIds, sessionId: payload.sessionId }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || `Add entries failed (${res.status})`)
    showEntriesModal.value = false
    selected.value = []
    await store.fetch(fy.value, group.value)
  } catch (e) {
    entriesError.value = e instanceof Error ? e.message : 'An error occurred'
    console.error('[ProfileListPage] onBulkEntries', e)
  } finally {
    entriesWorking.value = false
  }
}

function openEmail() {
  showEmailModal.value = true
  loadEmailTemplates()
}

async function loadEmailTemplates() {
  emailTemplatesLoading.value = true
  emailTemplatesError.value = ''
  emailTemplates.value = []
  try {
    const res = await fetch('/api/templates?context=Profile')
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = await res.json() as { data: TemplateResponse[] }
    emailTemplates.value = json.data
  } catch (e) {
    console.error('[ProfileListPage] load email templates', e)
    emailTemplatesError.value = 'Could not load email templates. Please try again.'
  } finally {
    emailTemplatesLoading.value = false
  }
}

async function onBulkEmail(payload: BulkEmailPayload) {
  emailWorking.value = true
  emailError.value = ''
  try {
    const profileIds = visibleSelected(selected.value, filtered.value)
      .filter(p => !p.isGroup && !!p.email?.trim())
      .map(p => p.id)
    const res = await fetch('/api/profiles/bulk-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profileIds, ...payload }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error || `Send email failed (${res.status})`)
    showEmailModal.value = false
    if (!payload.preview) selected.value = []
  } catch (e) {
    emailError.value = e instanceof Error ? e.message : 'An error occurred'
    console.error('[ProfileListPage] onBulkEmail', e)
  } finally {
    emailWorking.value = false
  }
}

async function onAddProfile(data: AddProfilePayload) {
  addProfileWorking.value = true
  addProfileError.value = ''
  try {
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      throw new Error(json.error || `Failed to create profile (${res.status})`)
    }
    const json = await res.json()
    showAddProfile.value = false
    await store.fetch(fy.value, group.value)
    if (json.data?.slug) router.push(profilePath(json.data.slug))
  } catch (e) {
    addProfileError.value = e instanceof Error ? e.message : 'An error occurred'
    console.error('[ProfileListPage] onAddProfile', e)
  } finally {
    addProfileWorking.value = false
  }
}

onMounted(async () => {
  groupsStore.fetch()
  // Initial profiles fetch is driven by the immediate filters-change watcher in ProfileListFilter
  try {
    const res = await fetch('/api/profiles/records/options')
    if (res.ok) {
      const json = await res.json()
      recordStates.value = json.data?.states ?? []
    }
  } catch (e) {
    console.error('[ProfileListPage] failed to load record options', e)
  }
})
</script>
