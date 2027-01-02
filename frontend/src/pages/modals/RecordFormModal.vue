<template>
  <ModalLayout
    :title="title ?? (record ? 'Edit Record' : 'Add Record')"
    :action="record ? 'Save' : 'Add'"
    :action-icon="record ? 'save' : 'add'"
    :show-delete="!!record"
    :working="working"
    :error="error || (attempted ? problem : '')"
    @action="save"
    @delete="emit('delete')"
    @close="emit('close')"
  >
    <div v-if="profileClick || archiveClick" class="modal-form-links">
      <AppButton v-if="profileClick" label="View Profile" icon="profile" @click="profileClick()" />
      <AppButton v-if="archiveClick" label="View Archive" icon="clock" @click="archiveClick()" />
    </div>
    <FormLayout :disabled="working">
      <FormRow title="Type" full-width>
        <span v-if="record" class="modal-form-readonly">{{ form.type }}</span>
        <ModalFormSelect v-else v-model="form.type" aria-label="Type" required>
          <option disabled value="">Select type…</option>
          <option v-for="t in types" :key="t">{{ t }}</option>
        </ModalFormSelect>
      </FormRow>
      <FormRow title="State" full-width>
        <ModalFormSelect v-model="form.state" aria-label="State" :disabled="!form.type" required>
          <option disabled value="">Select state…</option>
          <option v-for="s in available" :key="s.id">{{ s.name }}</option>
        </ModalFormSelect>
      </FormRow>
      <FormRow title="Date" full-width>
        <ModalFormInput v-model="form.date" aria-label="Date" type="date" required />
      </FormRow>
      <div v-if="fields.start || fields.end" class="record-period">
        <FormRow v-if="fields.start" :title="caption(fields.start)" full-width>
          <ModalFormInput v-model="form.start" :aria-label="fields.start.label" type="date"
            :required="fields.start.required" :max="form.end || undefined" />
        </FormRow>
        <FormRow v-if="fields.end" :title="caption(fields.end)" full-width>
          <ModalFormInput v-model="form.end" :aria-label="fields.end.label" type="date"
            :required="fields.end.required" :min="form.start || undefined" />
        </FormRow>
      </div>
      <FormRow v-if="fields.subtype" :title="caption(fields.subtype)" full-width>
        <ModalFormSelect v-if="fields.subtype.choices" v-model="form.subtype"
          :aria-label="fields.subtype.label" :required="fields.subtype.required">
          <option value="" :disabled="fields.subtype.required">Select {{ fields.subtype.label.toLowerCase() }}…</option>
          <option v-for="option in fields.subtype.choices" :key="option">{{ option }}</option>
        </ModalFormSelect>
        <template v-else>
          <ModalFormInput v-model="form.subtype" :aria-label="fields.subtype.label" :list="listId"
            :required="fields.subtype.required" maxlength="255" autocomplete="off" />
          <datalist :id="listId">
            <option v-for="item in suggestions" :key="item" :value="item" />
          </datalist>
        </template>
      </FormRow>
      <FormRow :title="caption(fields.notes)" full-width>
        <ModalFormTextarea v-if="fields.notes.multiline" v-model="form.notes" :aria-label="fields.notes.label" maxlength="255" :rows="3" />
        <ModalFormInput v-else v-model="form.notes" :aria-label="fields.notes.label" maxlength="255" autocomplete="off" />
      </FormRow>
    </FormLayout>
  </ModalLayout>
  <ConfirmModal v-if="confirming" :title="correctingEnd ? 'Correct ended membership?' : 'Change State?'"
    :body="correctingEnd ? 'This changes the original membership. If the volunteer is rejoining, cancel and add a new Record.' : `Update this Record to ${form.state}?`"
    confirm-label="Save" confirm-icon="save" @close="confirming = false" @confirm="submit" />
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import type { RecordResponse } from '../../../../types/api-responses'
import { stateTypes, statesOfType, type RecordState } from '../../../../types/record-state'
import { initialDetails, recordFormError, recordFormOptions, subtypeSuggestions, type RecordFormValues, type RecordEditValues, type SubtypeSource } from '../../../../types/record-form'
import { ukToday } from '../../../../types/uk-date'
import ModalLayout from '../../components/ModalLayout.vue'
import AppButton from '../../components/AppButton.vue'
import FormLayout from '../../components/FormLayout.vue'
import FormRow from '../../components/FormRow.vue'
import ModalFormTextarea from '../../components/forms/ModalFormTextarea.vue'
import ModalFormInput from '../../components/forms/ModalFormInput.vue'
import ModalFormSelect from '../../components/forms/ModalFormSelect.vue'
import ConfirmModal from './ConfirmModal.vue'

const props = defineProps<{
  states: RecordState[]
  records: SubtypeSource[]
  record?: RecordResponse
  title?: string
  working?: boolean
  error?: string
  profileClick?: () => void
  archiveClick?: () => void
}>()
const emit = defineEmits<{
  close: []
  add: [payload: RecordFormValues]
  save: [payload: RecordEditValues]
  delete: []
}>()

const listId = useId()
const attempted = ref(false)
const confirming = ref(false)
const saved = props.record
const correctingEnd = saved?.type === 'Charity Membership' && saved.stateName === 'End'
const form = reactive<RecordFormValues>({
  type: saved?.type ?? '',
  state: saved?.stateName ?? '',
  date: saved ? saved.date.slice(0, 10) : ukToday(),
  start: saved?.start?.slice(0, 10) ?? '',
  end: saved?.end?.slice(0, 10) ?? '',
  subtype: saved?.subtype ?? '',
  notes: saved?.notes ?? '',
})
const types = computed(() => stateTypes(props.states))
const available = computed(() => statesOfType(props.states, form.type))
const fields = computed(() => recordFormOptions(form.type, form.state))
const suggestions = computed(() => subtypeSuggestions(props.records, form.type))
const problem = computed(() => recordFormError(form))

function caption(field: { label: string; required?: boolean }) {
  return field.required ? field.label + ' (required)' : field.label
}

watch(() => form.type, type => {
  attempted.value = false
  form.state = available.value.length === 1 ? available.value[0].name : ''
  Object.assign(form, initialDetails(type, ukToday()))
})
watch(() => form.state, state => {
  if (saved) form.date = correctingEnd || state === saved.stateName ? saved.date.slice(0, 10) : ukToday()
  const defaults = initialDetails(form.type, form.date, state)
  for (const key of ['start', 'end'] as const) {
    if (!fields.value[key]) form[key] = ''
    else if (!form[key]) form[key] = saved?.[key]?.slice(0, 10) || defaults[key]
  }
})

function save() {
  attempted.value = true
  if (problem.value) return
  if (saved && form.state !== saved.stateName) confirming.value = true
  else submit()
}

function submit() {
  confirming.value = false
  const payload = { ...form, subtype: form.subtype.trim(), notes: form.notes.trim() }
  if (saved) {
    const { type, ...changes } = payload
    emit('save', { ...changes, intent: correctingEnd || form.state === saved.stateName ? 'correction' : 'decision' })
  } else emit('add', payload)
}
</script>

<style scoped>
.record-period {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: 0 0.75rem;
  border-bottom: 1px solid var(--color-border);
}
.record-period > * {
  min-width: 0;
  border-bottom: none;
}
</style>
