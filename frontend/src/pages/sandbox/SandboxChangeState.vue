<template>
  <RecordFormModal
    v-if="correcting && admin"
    title="Edit Current"
    :record="record"
    :records="records"
    :states="states"
    @close="correcting = false"
    @save="correction = $event"
    @delete="deleting = true"
  />
  <ModalLayout
    v-else
    title="Change State"
    :action="proposal ? 'Save' : undefined"
    :action-icon="proposal ? 'save' : undefined"
    :show-delete="admin && !proposal"
    :error="proposal && attempted ? problem : undefined"
    @action="save"
    @close="emit('close')"
    @delete="deleting = true"
  >
    <FormLayout>
      <FormRow title="Record">
        <strong>{{ identity }}</strong>
      </FormRow>
      <FormRow :title="proposal ? 'Proposed' : 'Current'">
        <strong>{{ decisionLabel(proposal ?? saved) }}</strong>
        <template v-if="!proposal"> · {{ formatDay(record.date) }}</template>
      </FormRow>
      <template v-if="proposal">
        <FormRow title="Date" full-width>
          <ModalFormInput v-model="draft.date" type="date" aria-label="Date" required />
        </FormRow>
        <template v-if="proposal.name === 'Valid'">
          <FormRow title="Start" full-width>
            <ModalFormInput v-model="draft.start" type="date" aria-label="Start" />
          </FormRow>
          <FormRow title="End (required)" full-width>
            <ModalFormInput v-model="draft.end" type="date" aria-label="End" required />
          </FormRow>
          <FormRow :title="fields.notes.label" full-width>
            <ModalFormInput v-model="draft.notes" :aria-label="fields.notes.label" maxlength="255" />
          </FormRow>
        </template>
        <FormRow v-else-if="proposal.name === 'Approve'" title="Participation">
          {{ formatDay(draft.start) }} – {{ formatDay(draft.end) }}
        </FormRow>
      </template>
      <FormRow v-else-if="actions.length" title="Actions" full-width>
        <div class="choices">
          <AppButton v-for="s in actions" :key="s.id" :label="s.name" @click="choose(s)" />
        </div>
      </FormRow>
      <FormRow v-else title="Actions">No further state changes for this record.</FormRow>
      <FormRow v-if="proposal || admin" title="" full-width>
        <AppButton v-if="proposal" label="Cancel" variant="secondary" @click="proposal = undefined" />
        <AppButton v-else label="Edit Current" icon="edit" variant="secondary" @click="correcting = true" />
      </FormRow>
    </FormLayout>
  </ModalLayout>
  <ConfirmModal
    v-if="admin && correction"
    title="Confirm correction"
    :body="`Correct ${identity} to ${correction.state} on ${formatDay(correction.date)}?`"
    confirm-label="Save"
    confirm-icon="save"
    @close="correction = undefined"
    @confirm="emit('save', correction)"
  />
  <DeleteModal
    v-if="admin && deleting"
    title="Delete Record?"
    :body="`Delete ${identity} · ${decisionLabel(saved)} · ${formatDay(record.date)}?`"
    @close="deleting = false"
    @confirm="emit('delete')"
  />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { RecordResponse } from '../../../../types/api-responses'
import type { RecordState } from '../../../../types/record-state'
import { recordFormError, recordFormOptions, type RecordEditValues } from '../../../../types/record-form'
import { ukToday } from '../../../../types/uk-date'
import AppButton from '../../components/AppButton.vue'
import ModalLayout from '../../components/ModalLayout.vue'
import FormLayout from '../../components/FormLayout.vue'
import FormRow from '../../components/FormRow.vue'
import ModalFormInput from '../../components/forms/ModalFormInput.vue'
import RecordFormModal from '../modals/RecordFormModal.vue'
import ConfirmModal from '../modals/ConfirmModal.vue'
import DeleteModal from '../modals/DeleteModal.vue'
import { nextStates } from './recordTransitions'

const props = defineProps<{
  record: RecordResponse
  records: RecordResponse[]
  states: RecordState[]
  admin: boolean
}>()
const emit = defineEmits<{ close: []; save: [values: RecordEditValues]; delete: [] }>()
const saved = computed(() => props.states.find(s => s.type === props.record.type && s.name === props.record.stateName))
const actions = computed(() => nextStates(props.states, props.record.type, props.record.stateName))
const identity = computed(() => [props.record.type, props.record.subtype].filter(Boolean).join(' · '))
const fields = computed(() => recordFormOptions(props.record.type))
const correcting = ref(false)
const deleting = ref(false)
const attempted = ref(false)
const correction = ref<RecordEditValues>()
const proposal = ref<RecordState>()
const draft = ref<RecordEditValues>(details())
const problem = computed(() => recordFormError({ ...draft.value, type: props.record.type }))

function formatDay(value: string) {
  return value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' }) : 'Date unknown'
}

function decisionLabel(state?: RecordState) {
  return state?.config?.display?.stateDate?.label ?? (state?.name === 'Approve' ? 'Approved' : state?.name ?? props.record.stateName)
}

function details(): RecordEditValues {
  const r = props.record
  return { state: r.stateName, date: r.date, start: r.start ?? '', end: r.end ?? '', notes: r.notes ?? '', subtype: r.subtype ?? '' }
}

function choose(state: RecordState) {
  draft.value = { ...details(), state: state.name, date: ukToday() }
  attempted.value = false
  proposal.value = state
}

function save() {
  attempted.value = true
  if (proposal.value && !problem.value) emit('save', { ...draft.value, notes: draft.value.notes.trim() })
}
</script>

<style scoped>
.choices {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>
