<template>
  <ModalLayout
    :title="title ?? 'Edit Record'"
    action="Save"
    action-icon="save"
    show-delete
    :working="working"
    :error="error"
    @close="emit('close')"
    @action="save"
    @delete="emit('delete')"
  >
    <div v-if="profileClick || archiveClick" class="modal-form-links">
      <AppButton v-if="profileClick" label="View Profile" icon="profile" @click="profileClick!()" />
      <AppButton v-if="archiveClick" label="View Archive" icon="clock" @click="archiveClick!()" />
    </div>

    <FormLayout :disabled="working">
      <FormRow title="Type" :full-width="true">
        <span class="modal-form-readonly">{{ record.type }}</span>
      </FormRow>
      <FormRow title="State" :full-width="true">
        <ModalFormSelect v-model="form.state">
          <option v-for="s in stateNames" :key="s" :value="s">{{ s }}</option>
        </ModalFormSelect>
      </FormRow>
      <FormRow :title="dateTitle" :full-width="true">
        <ModalFormInput v-model="form.date" type="date" />
      </FormRow>
      <FormRow title="Notes" :full-width="true">
        <ModalFormInput v-model="form.notes" />
      </FormRow>
    </FormLayout>
  </ModalLayout>
  <ConfirmModal
    v-if="confirmingState"
    title="Change State?"
    :body="`Update this Record to ${form.state}?`"
    confirm-label="Save"
    confirm-icon="save"
    @close="confirmingState = false"
    @confirm="submit"
  />
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ukToday } from '../../../../types/uk-date'
import ConfirmModal from './ConfirmModal.vue'
import type { RecordResponse } from '../../../../types/api-responses'
import { canChooseState, dateLabel, statesOfType, type RecordState } from '../../../../types/record-state'
import ModalLayout from '../../components/ModalLayout.vue'
import AppButton from '../../components/AppButton.vue'
import FormLayout from '../../components/FormLayout.vue'
import FormRow from '../../components/FormRow.vue'
import ModalFormInput from '../../components/forms/ModalFormInput.vue'
import ModalFormSelect from '../../components/forms/ModalFormSelect.vue'

export interface SaveRecordPayload {
  state: string
  date: string
  notes: string
}

const props = defineProps<{
  record: RecordResponse
  /** The States list: Edit offers the Record's Type's States. */
  states: RecordState[]
  working: boolean
  error?: string
  /** Heading; defaults to "Edit Record". The Records page uses the Profile's name, as Edit Entry does. */
  title?: string
  /** Shows View Profile at the top (Records page), as Edit Entry does. */
  profileClick?: () => void
  /** Shows View Archive at the top: the Records page for this Profile and Type (viewRecords). */
  archiveClick?: () => void
  /** The Profile's current Record of its Type: confirm a change to its State. */
  isCurrent?: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [payload: SaveRecordPayload]
  delete: []
}>()

const form = reactive({
  state: props.record.stateName,
  date: props.record.date?.slice(0, 10) ?? '',
  notes: props.record.notes ?? '',
})

const dateTitle = computed(() => dateLabel(statesOfType(props.states, props.record.type).find(s => s.name === form.state)))

/** The Record's Type's States (by ID); its current State stays offered even if it's no longer listed. */
const stateNames = computed(() => {
  const names = statesOfType(props.states, props.record.type).filter(s => canChooseState(s, props.record.stateName)).map(st => st.name)
  return props.record.stateName && !names.includes(props.record.stateName) ? [props.record.stateName, ...names] : names
})

const confirmingState = ref(false)

watch(() => form.state, state => {
  if (props.isCurrent) form.date = state === props.record.stateName ? props.record.date.slice(0, 10) : ukToday()
})

function save() {
  if (props.isCurrent && form.state !== props.record.stateName) {
    confirmingState.value = true
    return
  }
  submit()
}

function submit() {
  confirmingState.value = false
  emit('save', {
    state: form.state,
    date: form.date,
    notes: form.notes,
  })
}
</script>

