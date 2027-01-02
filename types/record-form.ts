import bikeParkWales from '../config/record-types/bike-park-wales.json'
import charityMembership from '../config/record-types/charity-membership.json'
import discountCard from '../config/record-types/discount-card.json'
import dofe from '../config/record-types/dofe.json'
import facebookGroup from '../config/record-types/facebook-group.json'
import firstAidCertificate from '../config/record-types/first-aid-certificate.json'
import newsletterConsent from '../config/record-types/newsletter-consent.json'
import parkingPermit from '../config/record-types/parking-permit.json'
import photoConsent from '../config/record-types/photo-consent.json'
import privacyConsent from '../config/record-types/privacy-consent.json'

export type ConsentType = 'Photo Consent' | 'Privacy Consent'
export function isConsentType(type: unknown): type is ConsentType {
  return type === 'Photo Consent' || type === 'Privacy Consent'
}

// The current form covers both answers. Older versions remain available for corrections.
export const currentConsentTerms = privacyConsent.subtype.choices[0]

interface Field {
  label?: string
  required?: boolean
  states?: string[]
  requiredFor?: string[]
}

interface TypeOptions {
  name: string
  start?: Field
  end?: Field
  subtype?: Field & { choices?: string[] }
  notes?: Field & { multiline?: boolean }
  periodDefault?: string
}

const options: TypeOptions[] = [
  bikeParkWales, charityMembership, discountCard, dofe, facebookGroup, firstAidCertificate, newsletterConsent, parkingPermit, photoConsent, privacyConsent,
]

export function recordFormOptions(type: string, state?: string) {
  const config = options.find(o => o.name === type)
  function period(field: Field | undefined, label: string) {
    if (!field || (state !== undefined && field.states && !field.states.includes(state))) return undefined
    return { label, ...field, required: field.required || field.requiredFor?.includes(state ?? '') }
  }
  return {
    start: period(config?.start, 'Start'),
    end: period(config?.end, 'End'),
    subtype: config?.subtype && { label: 'Subtype', ...config.subtype },
    notes: { label: 'Notes', multiline: true, ...config?.notes, required: config?.notes?.required || config?.notes?.requiredFor?.includes(state ?? '') },
    periodDefault: config?.periodDefault,
  }
}

export function initialDetails(type: string, today: string, state = '') {
  const fields = recordFormOptions(type, state)
  const cohort = fields.start && fields.periodDefault === 'september-year'
  const year = Number(today.slice(0, 4)) - (today.slice(5, 7) < '09' ? 1 : 0)
  return {
    start: cohort ? year + '-09-01' : '',
    end: cohort ? (year + 1) + '-08-31' : '',
    subtype: isConsentType(type) ? currentConsentTerms : '',
    notes: '',
  }
}

export type RecordFormValues = ReturnType<typeof initialDetails> & { type: string; state: string; date: string }

export type RecordEditValues = Omit<RecordFormValues, 'type'> & { intent: 'decision' | 'correction' }
export type SubtypeSource = { type: string; subtype?: string }

export function recordFormError(form: RecordFormValues): string {
  if (!form.type || !form.state || !form.date) return 'Choose a type, state and date.'
  const fields = recordFormOptions(form.type, form.state)
  for (const key of ['date', 'start', 'end'] as const) {
    const day = form[key]
    if (day && key !== 'date' && !fields[key]) return (key === 'start' ? 'Start' : 'End') + ' is not available for ' + form.state
    if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day)) return 'Invalid ' + (key === 'date' ? 'Date' : fields[key]?.label ?? key)
  }
  for (const key of ['start', 'end', 'subtype', 'notes'] as const) {
    const field = fields[key]
    if (field && form[key].trim().length > 255) return field.label + ' must be 255 characters or fewer.'
    if (field?.required && !form[key].trim()) return field.label + ' is required.'
  }
  if (fields.start && fields.end && form.start && form.end && form.start > form.end) {
    return fields.start.label + ' must be on or before ' + fields.end.label + '.'
  }
  if (form.type === 'Parking Permit' && form.notes.split(/\r\n?|\n/).filter(line => line.trim()).length > 2) {
    return 'Enter up to two vehicle registrations, one per line.'
  }
  const choices = fields.subtype?.choices
  if (choices && form.subtype && !choices.includes(form.subtype)) return 'Choose a listed value.'
  return ''
}

export function subtypeSuggestions(records: SubtypeSource[], type: string): string[] {
  const values = new Map<string, string>()
  for (const r of records) {
    if (r.type !== type) continue
    const value = r.subtype?.trim()
    if (value && !values.has(value.toLowerCase())) values.set(value.toLowerCase(), value)
  }
  return [...values.values()].sort((a, b) => a.localeCompare(b, 'en-GB'))
}
