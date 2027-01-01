<template>
  <DefaultLayout>
    <h1 class="sr-only">{{ title }}</h1>
    <PageHeader>{{ title }}</PageHeader>
    <div v-if="wrap" class="wrap-lights" aria-hidden="true">
      <span v-for="bulb in 16" :key="bulb" class="wrap-light"></span>
    </div>
    <LoadingSpinner v-if="loading" />
    <div v-else-if="error" class="p-6">
      <AlertBanner type="error" :message="error" />
    </div>
    <div v-else-if="wrap" class="space-y-8 p-6">
      <LayoutColumns ratio="2-1">
        <template #header>
          <SectionHeader>Your stats</SectionHeader>
        </template>
        <template #left>
          <CardTitle>{{ formatHours(wrap.hours) }} hours volunteered</CardTitle>
          <div class="wrap-bars">
            <div v-for="month in wrap.months" :key="month.label" class="wrap-bar">
              <span>{{ month.label }}</span>
              <span class="wrap-track" aria-hidden="true">
                <span
                  :class="{ 'wrap-busiest': month.hours > 0 && month.hours === maxHours }"
                  :style="{ width: (maxHours ? 100 * month.hours / maxHours : 0) + '%' }"
                />
              </span>
              <strong>{{ formatHours(month.hours) }}h</strong>
            </div>
          </div>
        </template>
        <template #right>
          <CardTitle>All these trails</CardTitle>
          <TermCloud :tags="profile?.wrapTrailHours ?? []" height="auto" />
        </template>
      </LayoutColumns>

      <section v-if="matchesHoursFilter(wrap.hours, '15plus') && wrap.crews.length">
        <SectionHeader>{{ wrap.crews.some(crew => crew.isRegular) ? "You're a regular" : 'Your crews' }}</SectionHeader>
        <ul class="flex flex-wrap gap-2">
          <li
            v-for="crew in wrap.crews"
            :key="crew.key"
            class="px-3 py-2 font-semibold"
            :class="crew.isRegular ? 'bg-dtv-green text-dtv-light' : 'bg-dtv-sand'"
          >
            {{ crew.name }} <strong>{{ formatHours(crew.hours) }}h</strong>
            <span v-if="crew.isRegular" class="sr-only"> (regular)</span>
          </li>
        </ul>
      </section>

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
        <p v-else-if="!covers.length">No photos from your digs in this period.</p>
      </section>

      <section class="wrap-christmas-card" aria-labelledby="wrap-thanks">
        <div class="wrap-card-stars" aria-hidden="true">✧ ✦ ✧</div>
        <h2 id="wrap-thanks">Thank you, and Merry Christmas!</h2>
        <p>Thanks for all the time you gave to the trails this year.</p>
        <p class="wrap-card-signature">From all of us at<br />Dean Trail Volunteers</p>
      </section>
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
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
import { matchesHoursFilter } from '../../../types/hours'
import { ukToday } from '../../../types/uk-date'
import { buildWrapData, wrapDateLabel, wrapYear } from './wrapData'

const today = ukToday()
const year = wrapYear(today)
const WRAP_TITLE = `Your ${year} DTV Wrap`
const router = useRouter()
const viewer = useViewer()
const sessionList = useSessionListStore()
const profile = ref<ProfileDetailResponse>()
const loading = ref(true)
const error = ref('')
const title = computed(() => profile.value?.name ? `${profile.value.name} — ${WRAP_TITLE}` : WRAP_TITLE)
usePageTitle(title)

const wrap = computed(() => profile.value ? buildWrapData(profile.value, sessionList.sessions, today) : undefined)
const maxHours = computed(() => Math.max(0, ...(wrap.value?.months.map(month => month.hours) ?? [])))
const formatHours = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format
const covers = computed(() => (wrap.value?.digs ?? []).flatMap(dig => {
  if (!dig.coverUrl) return []
  const item: MediaItem = {
    id: String(dig.id), listItemId: 0, url: dig.coverUrl, mimeType: 'image/jpeg', isPublic: true,
    title: `${wrapDateLabel(dig.date)}, ${dig.displayName || dig.groupName || 'Dig'}`,
  }
  return [{ item, dig }]
}))

function openDig(groupKey: string | undefined, date: string) {
  if (groupKey) void router.push(sessionPath(groupKey, date))
}

function signIn() {
  void router.replace({ path: '/login', query: { returnTo: '/wrap' } })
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
    const response = await fetch(`/api/profiles/${encodeURIComponent(user.profileSlug)}?wrapYear=${year}`, { signal: controller.signal })
    if (response.status === 401) {
      signIn()
      return
    }
    if (!response.ok) throw new Error(`Could not load volunteer profile (${response.status})`)
    const json: { data: ProfileDetailResponse } = await response.json()
    await sessionList.fetch()
    if (controller.signal.aborted) return
    if (sessionList.error) throw new Error(sessionList.error)
    profile.value = json.data
  } catch (cause) {
    if (controller.signal.aborted) return
    console.error('[WrapPage] Could not load Wrap:', cause)
    error.value = 'We couldn’t load your Wrap. Please try again.'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<style scoped>
.wrap-lights {
  display: flex;
  justify-content: space-around;
  align-items: flex-end;
  width: min(26rem, calc(100% - 3rem));
  height: 1rem;
  margin: 0 1.5rem 0.75rem;
  border-bottom: 2px solid var(--color-dtv-green-dark);
  border-radius: 0 0 50% 50%;
}

.wrap-light {
  position: relative;
  flex: 0 0 0.4rem;
  height: 0.65rem;
  top: 0.55rem;
  border-radius: 50%;
  background: #e9b440;
  box-shadow: 0 0 5px #e9b44680;
}

.wrap-light:nth-child(3n + 2) {
  background: var(--color-dtv-green);
  box-shadow: 0 0 5px #4faf4a66;
}

.wrap-light:nth-child(3n + 3) {
  background: #fff2ce;
  box-shadow: 0 0 5px #dcc384;
}

.wrap-christmas-card {
  max-width: 34rem;
  margin-inline: auto;
  padding: clamp(1.25rem, 5vw, 2rem);
  border: 1px solid #b29a59;
  box-shadow: inset 0 0 0 5px #fffdf3, inset 0 0 0 6px #d7ca9e;
  background: #fffdf3;
  color: #254a35;
  text-align: center;
  font-family: 'Segoe Print', 'Bradley Hand', 'Apple Chancery', Z003, cursive;
  font-size: clamp(1.2rem, 3vw, 1.6rem);
  line-height: 1.35;
}

.wrap-christmas-card h2 {
  margin: 0 0 0.35rem;
  font: inherit;
  font-size: 1.5em;
  font-weight: 600;
}

.wrap-card-stars {
  color: #94752f;
  letter-spacing: 0.2em;
}

.wrap-card-signature {
  margin-top: 0.75rem;
  font-size: 0.9em;
}

.wrap-bars {
  background: var(--color-dtv-sand);
  padding: 1rem;
}

.wrap-bar {
  display: grid;
  grid-template-columns: 3rem minmax(2rem, 1fr) minmax(3.5rem, auto);
  align-items: center;
  gap: 0.5rem;
  min-height: 28px;
}

.wrap-track {
  height: 0.75rem;
  background: var(--color-dtv-light);
}

.wrap-bar strong {
  text-align: right;
}

.wrap-track span {
  display: block;
  height: 100%;
  background: var(--color-dtv-gold);
}
.wrap-track .wrap-busiest {
  background: var(--color-dtv-green);
}
</style>
