<template>
  <div class="prl-wrap">
    <div class="prl-header">
      <h2 class="prl-title">Records</h2>
      <div class="prl-actions">
        <RouterLink v-if="viewAllTo" :to="viewAllTo" class="prl-link">View All</RouterLink>
        <a
          v-if="showConsentLink"
          :href="`/profiles/${profileSlug}/consent`"
          class="prl-link"
        >Consent</a>
        <button
          v-if="allowEdit"
          class="prl-add-btn"
          @click="openAdd"
        >+ Add</button>
      </div>
    </div>

    <p v-if="!records.length" class="prl-empty">No records.</p>

    <div v-else class="prl-list">
      <RecordChip
        v-for="r in current"
        :key="r.id"
        :record="r"
        :detail="permitDetail(r)"
        :disabled="!allowEdit"
        @click="allowEdit && openEdit(r)"
      />
    </div>

    <RecordFormModal
      v-if="showAdd || editingRecord"
      :record="editingRecord ?? undefined"
      :records="subtypeSources ?? records"
      :states="states"
      :working="workingAdd || workingEdit"
      :error="showAdd ? addError : editError"
      :archive-click="editingRecord && showArchive ? () => emit('viewArchive', editingRecord!) : undefined"
      @close="closeForms"
      @add="onAdd"
      @save="onSave"
      @delete="onDelete"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ukToday } from '../../../../types/uk-date'
import { profileSummary } from '../../utils/currentRecord'
import type { RecordResponse } from '../../../../types/api-responses'
import type { RecordState } from '../../../../types/record-state'
import RecordChip from '../records/RecordChip.vue'
import RecordFormModal from '../../pages/modals/RecordFormModal.vue'
import type { RecordFormValues, RecordEditValues, SubtypeSource } from '../../../../types/record-form'

const props = withDefaults(defineProps<{
  records: RecordResponse[]
  subtypeSources?: SubtypeSource[]
  profileId: number
  profileSlug: string
  showConsentLink?: boolean
  allowEdit?: boolean
  /** The Records page filtered to this Profile; shows View All (viewRecords). */
  viewAllTo?: string
  /** Shows View Archive in Edit Record (viewRecords); the page goes there on viewArchive. */
  showArchive?: boolean
  /** The States list, for Add and Edit. */
  states?: RecordState[]
}>(), {
  states: () => [],
})

const current = computed(() => profileSummary(props.records, ukToday()))

function permitDetail(record: RecordResponse) {
  if (record.type !== 'Parking Permit') return
  if (record.stateName === 'Accept' && !record.notes?.trim()) return 'Awaiting registrations'
  if (props.allowEdit) return record.notes?.split(/\r?\n/).map(line => line.trim()).filter(Boolean).join(' · ')
}

const emit = defineEmits<{
  addRecord: [payload: RecordFormValues]
  saveRecord: [id: number, payload: RecordEditValues]
  deleteRecord: [id: number]
  viewArchive: [record: RecordResponse]
}>()

const showAdd = ref(false)
const editingRecord = ref<RecordResponse | null>(null)
const workingAdd = ref(false)
const workingEdit = ref(false)
const addError = ref('')
const editError = ref('')

function closeForms() {
  addError.value = ''
  editError.value = ''
  showAdd.value = false
  editingRecord.value = null
}

function openAdd() {
  showAdd.value = true
}

function openEdit(r: RecordResponse) {
  editingRecord.value = r
}

function onAdd(payload: RecordFormValues) {
  workingAdd.value = true
  addError.value = ''
  emit('addRecord', payload)
}

function onSave(payload: RecordEditValues) {
  workingEdit.value = true
  editError.value = ''
  emit('saveRecord', editingRecord.value!.id, payload)
}

function onDelete() {
  workingEdit.value = true
  editError.value = ''
  emit('deleteRecord', editingRecord.value!.id)
}

defineExpose({
  onAddSuccess() {
    showAdd.value = false
    workingAdd.value = false
    addError.value = ''
  },
  onAddError(msg: string) {
    workingAdd.value = false
    addError.value = msg
  },
  onSaveSuccess() {
    editingRecord.value = null
    workingEdit.value = false
    editError.value = ''
  },
  onSaveError(msg: string) {
    workingEdit.value = false
    editError.value = msg
  },
  onDeleteSuccess() {
    editingRecord.value = null
    workingEdit.value = false
    editError.value = ''
  },
})
</script>

<style scoped>
.prl-wrap {
  background: var(--color-white);
  padding: 1.25rem 1.5rem;
}

.prl-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.prl-title {
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-text);
  margin: 0;
}

.prl-actions {
  display: flex;
  gap: 0.75rem;
  align-items: center;
}

.prl-link {
  font-size: 0.85rem;
  color: var(--color-dtv-green);
  text-decoration: none;
}
.prl-link:hover { text-decoration: underline; }

.prl-add-btn {
  font-size: 0.85rem;
  background: none;
  border: none;
  color: var(--color-dtv-green);
  cursor: pointer;
  padding: 0;
}

.prl-empty {
  font-size: 0.9rem;
  color: var(--color-text-muted);
  margin: 0;
}

.prl-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
