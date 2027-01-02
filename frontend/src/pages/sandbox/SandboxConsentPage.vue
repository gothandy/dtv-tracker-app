<template>
  <DefaultLayout>
    <div class="sandbox">
      <RouterLink to="/sandbox" class="back">← Sandbox</RouterLink>
      <h1>ConsentPage</h1>

      <!-- Loading -->
      <h2>Loading</h2>
      <div class="task-body">
        <FormCard title="Collect Consent">
          <p class="status-text">Loading…</p>
        </FormCard>
      </div>

      <!-- Error -->
      <h2>Load error</h2>
      <div class="task-body">
        <AlertBanner message="You do not have permission to collect consent for this profile." type="error" />
      </div>

      <p>Sample data only. Saving here shows the answers without writing to SharePoint.</p>
      <template v-for="example in examples" :key="example.title">
        <h2>{{ example.title }}</h2>
        <div class="task-body">
          <ConsentForm name="Jane Smith" :emails="example.emails" terms="v1.0" :error="example.error"
            @submit="answers[example.title] = $event" />
          <p v-if="answers[example.title]" role="status">
            {{ answers[example.title].email }} · Terms {{ answers[example.title].terms }} ·
            Privacy accepted · Photos {{ answers[example.title].photoConsent ? 'accepted' : 'declined' }}
          </p>
        </div>
      </template>

      <!-- Success -->
      <h2>Success</h2>
      <div class="task-body">
        <FormCard title="Consent recorded">
          <p class="status-text">Consent has been saved for <strong>Jane Smith</strong>.</p>
          <FormSubmitRow>
            <AppButton usage="task" label="Back to profile" />
          </FormSubmitRow>
        </FormCard>
      </div>

    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import '../../styles/sandbox.css'
import { ref } from 'vue'
import { usePageTitle } from '../../composables/usePageTitle'
import DefaultLayout from '../../layouts/DefaultLayout.vue'
import FormCard from '../../components/forms/FormCard.vue'
import ConsentForm from '../../components/profiles/ConsentForm.vue'
import FormSubmitRow from '../../components/forms/FormSubmitRow.vue'
import AppButton from '../../components/AppButton.vue'
import AlertBanner from '../../components/forms/AlertBanner.vue'

usePageTitle('Sandbox — ConsentPage')

const examples = [
  { title: 'Verified sign-in or one Profile address', emails: ['jane@example.org'] },
  { title: 'Staff choosing a Profile address', emails: ['jane@example.org', 'jane.smith@example.net'] },
  { title: 'No email available', emails: [] },
  { title: 'Save error', emails: ['jane@example.org'], error: 'Could not save consent. Please try again.' },
]
const answers = ref<Record<string, { email: string; terms: string; photoConsent: boolean }>>({})
</script>

<style scoped>
.task-body {
  max-width: 26rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.status-text {
  font-size: 0.9rem;
  color: var(--color-dtv-dark);
  opacity: 0.7;
  margin: 0;
  text-align: center;
  line-height: 1.5;
}

.status-text strong {
  opacity: 1;
  font-weight: 700;
}
</style>
