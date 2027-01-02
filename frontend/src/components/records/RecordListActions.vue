<template>
  <div class="list-actions">
    <span class="list-actions-stats">
      {{ selectedRecords.length }} / {{ records.length }} records
    </span>
    <div class="list-actions-buttons">
      <AppButton v-if="allowExport" label="Download CSV" icon="download" mode="icon-only" :disabled="!selectedRecords.length" @click="onDownload" />
      <AppButton label="Share" icon="share" mode="icon-only" @click="shareCurrentUrl" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import AppButton from '../AppButton.vue'
import type { RecordListItemResponse } from '../../../../types/api-responses'
import { ukToday } from '../../../../types/uk-date'
import { downloadCsv } from '../../utils/listCsv'
import { shareCurrentUrl } from '../../utils/shareUrl'

const props = defineProps<{
  records: RecordListItemResponse[]
  selected: number[]
  allowExport?: boolean
}>()

const selectedRecords = computed(() => props.records.filter(r => props.selected.includes(r.id)))

function onDownload() {
  downloadCsv(`${ukToday()} Records.csv`,
    ['Name', 'Email', 'Type', 'State', 'Date', 'Start', 'End', 'Subtype', 'Notes'],
    selectedRecords.value.map(r => [
      r.profileName ?? '',
      r.profileEmail ?? '',
      r.type,
      r.stateName,
      r.date.slice(0, 10),
      r.start?.slice(0, 10) ?? '',
      r.end?.slice(0, 10) ?? '',
      r.subtype ?? '',
      r.notes ?? '',
    ])
  )
}
</script>
