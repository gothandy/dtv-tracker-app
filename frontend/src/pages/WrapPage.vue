<template>
  <DefaultLayout>
    <h1 class="sr-only">{{ title }}</h1>
    <PageHeader>{{ title }}</PageHeader>
    <LoadingSpinner v-if="loading" />
    <div v-else-if="error" class="p-6">
      <AlertBanner type="error" :message="error" />
    </div>
    <div v-else-if="wrap" class="space-y-8 p-6">
      <LayoutColumns ratio="2-1">
        <template #header>
          <SectionHeader>Your stats</SectionHeader>
          <p class="mb-4">{{ wrapDateLabel(wrap.start) }} to {{ wrapDateLabel(wrap.end) }}</p>
        </template>
        <template #left>
          <CardTitle>This many hours</CardTitle>
          <div class="wrap-bars">
            <div v-for="period in wrap.periods" :key="period.start" class="wrap-bar">
              <span>From {{ wrapDateLabel(period.start) }}</span>
              <span class="wrap-track" aria-hidden="true">
                <span :style="{ width: (100 * period.hours / maxHours) + '%' }" />
              </span>
              <strong>{{ formatHours(period.hours) }}h</strong>
            </div>
          </div>
          <p class="mt-3 font-semibold">{{ formatHours(wrap.hours) }} hours volunteered</p>
        </template>
        <template #right>
          <CardTitle>All these trails</CardTitle>
          <TermCloud :tags="wrap.tags" height="auto" />
        </template>
      </LayoutColumns>

      <section>
        <SectionHeader>All your Digs and Photos</SectionHeader>
        <MediaCarousel v-if="covers.length" :max-height="280" title="Photos from your digs">
          <MediaCard
            v-for="{ item, dig } in covers"
            :key="item.id"
            :item="item"
            clickable
            @select="openDig(dig.groupKey, dig.date)"
          />
        </MediaCarousel>
        <p v-if="!wrap.digs.length">No attended digs in this period.</p>
        <ul v-else-if="digsWithoutPhotos.length" class="mt-3 space-y-2">
          <li v-for="dig in digsWithoutPhotos" :key="dig.id">
            <RouterLink v-if="dig.groupKey" :to="sessionPath(dig.groupKey, dig.date)" class="underline">
              {{ wrapDateLabel(dig.date) }}, {{ dig.displayName || dig.groupName }}
            </RouterLink>
          </li>
        </ul>
      </section>

      <section v-if="wrap.hours > 15">
        <SectionHeader>Your regulars</SectionHeader>
        <p v-if="!wrap.regulars.length">No regular crews to show for this period.</p>
        <ul v-else class="flex flex-wrap gap-2">
          <li v-for="crew in wrap.regulars" :key="crew.groupId" class="bg-dtv-green px-3 py-2 font-semibold">
            {{ crew.groupName }} <strong>{{ formatHours(crew.hoursRolling) }}h</strong>
          </li>
        </ul>
      </section>
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { WRAP_PATH, WRAP_TITLE } from '../../../types/wrap'
import type { ProfileDetailResponse } from '../../../types/api-responses'
import AlertBanner from '../components/forms/AlertBanner.vue'
import CardTitle from '../components/CardTitle.vue'
import LayoutColumns from '../components/LayoutColumns.vue'
import LoadingSpinner from '../components/LoadingSpinner.vue'
import MediaCard from '../components/MediaCard.vue'
import MediaCarousel from '../components/MediaCarousel.vue'
import PageHeader from '../components/PageHeader.vue'
import SectionHeader from '../components/SectionHeader.vue'
import TermCloud from '../components/TermCloud.vue'
import { usePageTitle } from '../composables/usePageTitle'
import { useViewer } from '../composables/useViewer'
import DefaultLayout from '../layouts/DefaultLayout.vue'
import { sessionPath } from '../router'
import { useSessionListStore } from '../stores/sessionList'
import type { MediaItem } from '../types/media'
import { buildWrapData, wrapDateLabel } from './wrapData'

const router = useRouter()
const viewer = useViewer()
const sessionList = useSessionListStore()
const profile = ref<ProfileDetailResponse>()
const loading = ref(true)
const error = ref('')
const title = computed(() => profile.value?.name ? `${profile.value.name} — ${WRAP_TITLE}` : WRAP_TITLE)
usePageTitle(title)

const wrap = computed(() => profile.value ? buildWrapData(profile.value, sessionList.sessions) : undefined)
const maxHours = computed(() => Math.max(1, ...(wrap.value?.periods.map(period => period.hours) ?? [])))
const formatHours = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format
const covers = computed(() => (wrap.value?.digs ?? []).flatMap(dig => {
  if (!dig.coverUrl) return []
  const item: MediaItem = {
    id: String(dig.id), listItemId: 0, url: dig.coverUrl, mimeType: 'image/jpeg', isPublic: true,
    title: `${wrapDateLabel(dig.date)}, ${dig.displayName || dig.groupName || 'Dig'}`,
  }
  return [{ item, dig }]
}))
const digsWithoutPhotos = computed(() => wrap.value?.digs.filter(dig => !dig.coverUrl) ?? [])

function openDig(groupKey: string | undefined, date: string) {
  if (groupKey) void router.push(sessionPath(groupKey, date))
}

function signIn() {
  void router.replace({ path: '/login', query: { returnTo: WRAP_PATH } })
}

watch(() => [viewer.ready, viewer.user] as const, async ([ready, user], _, onCleanup) => {
  if (!ready) return
  profile.value = undefined
  error.value = ''
  loading.value = true
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    if (!user) {
      signIn()
      return
    }
    if (!user.profileSlug) {
      error.value = 'We couldn’t find a volunteer profile for your sign-in.'
      return
    }
    const response = await fetch(`/api/profiles/${encodeURIComponent(user.profileSlug)}`, { signal: controller.signal })
    if (response.status === 401) {
      signIn()
      return
    }
    if (!response.ok) throw new Error('Could not load volunteer profile')
    const json: { data: ProfileDetailResponse } = await response.json()
    await sessionList.fetch()
    if (controller.signal.aborted) return
    if (sessionList.error) throw new Error(sessionList.error)
    profile.value = json.data
  } catch {
    if (!controller.signal.aborted) error.value = 'We couldn’t load your Wrap. Please try again.'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<style scoped>
.wrap-bars {
  background: var(--color-dtv-sand);
  padding: 1rem;
}

.wrap-bar {
  display: grid;
  grid-template-columns: minmax(0, 9rem) minmax(2rem, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  min-height: 44px;
}

.wrap-track {
  height: 0.75rem;
  background: var(--color-dtv-light);
}

.wrap-track span {
  display: block;
  height: 100%;
  background: var(--color-dtv-gold);
}
</style>
