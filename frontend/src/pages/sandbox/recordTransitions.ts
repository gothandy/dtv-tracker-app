import type { RecordTypeName } from '../../../../types/record-types'
import { canChooseState, statesOfType, type RecordState } from '../../../../types/record-state'

// Proposed next actions for existing items only. An absent source State ends this item.
type Actions = Partial<Record<string, string[]>>
const consent = { Accept: ['Decline'], Decline: ['Accept'] }
const invitation = { Invite: ['Accept', 'Decline'] }
const benefit = { ...invitation, Accept: ['Valid'] }
const next: Record<RecordTypeName, Actions> = {
  'Privacy Consent': consent,
  'Photo Consent': consent,
  'Newsletter Consent': { ...invitation, ...consent },
  'Facebook Group': { ...invitation, ...consent },
  'Charity Membership': { ...invitation, Accept: ['Remove'] },
  'Discount Card': benefit,
  'Parking Permit': benefit,
  'Bike Park Wales': { ...invitation, Accept: ['Redeem'] },
  'First Aid Certificate': {},
  DofE: { Request: ['Approve'], Approve: ['Complete'], Complete: ['Submit'] },
}

export function nextStates(states: RecordState[], type: string, saved: string) {
  const actions = next[type as RecordTypeName]?.[saved] ?? []
  return statesOfType(states, type).filter(s => actions.includes(s.name) && canChooseState(s, saved))
}
