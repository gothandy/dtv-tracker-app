import { ukToday } from '../../../types/uk-date'
import type { ProfileDetailResponse } from '../../../types/api-responses'
import type { Session } from '../types/session'

export function wrapYear(today: string): number {
  const year = Number(today.slice(0, 4))
  return today < `${year}-04-01` ? year - 1 : year
}

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const dateLabel = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

export function wrapDateLabel(date: string) {
  return dateLabel.format(new Date(date))
}

function sessionKey(groupKey: string | undefined, date: string) {
  return groupKey ? `${groupKey}/${date.slice(0, 10)}` : undefined
}

export function buildWrapData(profile: ProfileDetailResponse, sessions: Session[], today = ukToday()) {
  const year = wrapYear(today)
  const start = `${year}-01-01`
  const yearEnd = `${year}-12-31`
  const end = today < yearEnd ? today : yearEnd
  const months = Array.from({ length: 12 }, (_, month) => ({
    label: monthLabel.format(new Date(Date.UTC(year, month, 1))),
    hours: 0,
  }))

  const attendedDigs = new Set<string>()
  const regularCrewKeys = new Set(profile.groupHours.filter(group => group.isRegular).map(group => group.groupKey))
  for (const session of sessions) {
    if (session.isRegular && session.groupKey) regularCrewKeys.add(session.groupKey)
  }
  const crews = new Map<string, { key: string; name: string; hours: number; isRegular: boolean }>()
  for (const entry of profile.entries) {
    const day = entry.date.slice(0, 10)
    if (entry.cancelled || day < start || day > end) continue
    const month = months[Number(day.slice(5, 7)) - 1]
    if (!month) continue
    month.hours += entry.hours
    if (!entry.groupKey || (!entry.checkedIn && entry.hours <= 0)) continue
    const crew = crews.get(entry.groupKey)
    crews.set(entry.groupKey, {
      key: entry.groupKey,
      name: entry.groupName || crew?.name || entry.groupKey,
      hours: (crew?.hours ?? 0) + entry.hours,
      isRegular: regularCrewKeys.has(entry.groupKey),
    })
    const key = sessionKey(entry.groupKey, day)!
    attendedDigs.add(key)
  }

  const digs = sessions.filter(session => {
    const key = sessionKey(session.groupKey, session.date)
    return key !== undefined && attendedDigs.has(key)
  }).sort((a, b) => a.date.localeCompare(b.date))

  return {
    months, digs,
    hours: months.reduce((total, month) => total + month.hours, 0),
    crews: [...crews.values()].sort((a, b) => b.hours - a.hours),
  }
}
