import { ukToday, ukYearAgo } from '../../../types/uk-date'
import type { ProfileDetailResponse, TagHoursItem } from '../../../types/api-responses'
import type { Session } from '../types/session'

const dateLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

export function wrapDateLabel(date: string) {
  return dateLabel.format(new Date(date))
}

function sessionKey(groupKey: string | undefined, date: string) {
  return groupKey ? `${groupKey}/${date.slice(0, 10)}` : undefined
}

export function buildWrapData(profile: ProfileDetailResponse, sessions: Session[], now = new Date()) {
  const start = ukYearAgo(now)
  const end = ukToday(now)
  const periods = [0, 3, 6, 9].map(offset => {
    const [year, month, day] = start.split('-').map(Number)
    const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate()
    const date = new Date(Date.UTC(year, month - 1 + offset, Math.min(day, lastDay)))
    return { start: date.toISOString().slice(0, 10), hours: 0 }
  })

  const hoursByDig = new Map<string, number>()
  for (const entry of profile.entries) {
    const day = entry.date.slice(0, 10)
    if (entry.cancelled || day < start || day > end) continue
    const period = periods.findLast(item => item.start <= day)
    if (period) period.hours += entry.hours
    const key = sessionKey(entry.groupKey, day)
    if (key && (entry.checkedIn || entry.hours > 0)) {
      hoursByDig.set(key, (hoursByDig.get(key) ?? 0) + entry.hours)
    }
  }

  const digs = sessions.filter(session => {
    const key = sessionKey(session.groupKey, session.date)
    return key !== undefined && hoursByDig.has(key)
  }).sort((a, b) => a.date.localeCompare(b.date))

  const tags = new Map<string, TagHoursItem>()
  for (const dig of digs) {
    const hours = hoursByDig.get(sessionKey(dig.groupKey, dig.date)!) ?? 0
    const uniqueLabels = new Set((dig.metadata ?? []).map(tag => tag.label.trim()).filter(Boolean))
    for (const label of uniqueLabels) {
      const current = tags.get(label)
      tags.set(label, { label, depth: label.split(':').length - 1, hours: (current?.hours ?? 0) + hours })
    }
  }

  return {
    start, end, periods, digs, tags: [...tags.values()],
    hours: periods.reduce((total, period) => total + period.hours, 0),
    regulars: profile.groupHours.filter(group => group.isRegular),
  }
}
