<template>
  <FormCard title="Collect Consent" :subtitle="`Collecting consent for ${name}`">
    <p v-if="!emails.length" class="form-error" role="alert">
      There’s no email address available for this profile. Check the profile before collecting consent.
    </p>
    <template v-else>
      <label v-if="emails.length > 1" class="consent-email">
        Email
        <ModalFormSelect v-model="email" :placeholder="!email" :disabled="working" required>
          <option disabled value="">Choose an email address…</option>
          <option v-for="address in emails" :key="address">{{ address }}</option>
        </ModalFormSelect>
      </label>
      <p v-else class="consent-email">Email <strong>{{ email }}</strong></p>
      <FormCheckboxItem
        v-model="privacyConsent"
        label="I agree to my personal data being stored and used for volunteer coordination."
        description="This includes your name, email address, and session attendance records."
        required
      />
      <FormCheckboxItem
        v-model="photoConsent"
        label="I agree to photos and videos of me being used in DTV communications."
        description="Photos may appear on social media, newsletters, and the DTV website."
      />
      <div class="consent-terms">
        <a href="/privacy" target="_blank">Read our privacy policy</a>
        <span>Terms {{ terms }}</span>
      </div>
      <FormSubmitRow>
        <AppButton usage="task" :label="working ? 'Saving…' : 'Save consent'"
          :disabled="!ready" :working="working" @click="submit" />
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      </FormSubmitRow>
    </template>
  </FormCard>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppButton from '../AppButton.vue'
import FormCard from '../forms/FormCard.vue'
import FormCheckboxItem from '../forms/FormCheckboxItem.vue'
import FormSubmitRow from '../forms/FormSubmitRow.vue'
import ModalFormSelect from '../forms/ModalFormSelect.vue'

const props = defineProps<{
  name: string
  emails: string[]
  terms: string
  working?: boolean
  error?: string
}>()
const emit = defineEmits<{
  submit: [answer: { email: string; terms: string; privacyConsent: true; photoConsent: boolean }]
}>()
const email = ref('')
const privacyConsent = ref(false)
const photoConsent = ref(false)
watch(() => props.emails, addresses => {
  email.value = addresses.length === 1 ? addresses[0] : ''
}, { immediate: true })
const ready = computed(() => !props.working && props.emails.includes(email.value) && privacyConsent.value)
function submit() {
  if (ready.value) emit('submit', {
    email: email.value, terms: props.terms, privacyConsent: true, photoConsent: photoConsent.value,
  })
}
</script>

<style scoped>
.consent-email {
  display: grid;
  gap: 0.35rem;
  margin: 0 0 0.25rem;
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.consent-terms {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.75rem;
  font-size: 0.85rem;
}
.consent-terms a { color: var(--color-dtv-green-dark); }
.form-error {
  font-size: 0.875rem;
  color: var(--color-dtv-dirt);
  text-align: center;
  margin: 0;
}
</style>
