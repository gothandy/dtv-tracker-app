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

interface Field {
  label?: string
  required?: boolean
}

interface TypeOptions {
  name: string
  start?: Field
  end?: Field
  subtype?: Field & { choices?: string[] }
  notes?: Field
  periodDefault?: string
}

const options: TypeOptions[] = [
  bikeParkWales, charityMembership, discountCard, dofe, facebookGroup, firstAidCertificate, newsletterConsent, parkingPermit, photoConsent, privacyConsent,
]

export function recordFormOptions(type: string) {
  const config = options.find(o => o.name === type)
  return {
    start: config?.start && { label: 'Start', ...config.start },
    end: config?.end && { label: 'End', ...config.end },
    subtype: config?.subtype && { label: 'Subtype', ...config.subtype },
    notes: { label: 'Notes', ...config?.notes },
    periodDefault: config?.periodDefault,
  }
}

export function initialDetails(type: string, today: string) {
  const cohort = recordFormOptions(type).periodDefault === 'september-year'
  const year = Number(today.slice(0, 4)) - (today.slice(5, 7) < '09' ? 1 : 0)
  return {
    start: cohort ? year + '-09-01' : '',
    end: cohort ? (year + 1) + '-08-31' : '',
    subtype: '',
    notes: '',
  }
}

export type RecordFormValues = ReturnType<typeof initialDetails> & { type: string; state: string; date: string }

export function recordFormError(form: RecordFormValues): string {
  if (!form.type || !form.state || !form.date) return 'Choose a type, state and date.'
  const fields = recordFormOptions(form.type)
  for (const key of ['start', 'end', 'subtype', 'notes'] as const) {
    const field = fields[key]
    if (field?.required && !form[key].trim()) return field.label + ' is required.'
  }
  if (fields.start && fields.end && form.start && form.end && form.start > form.end) {
    return fields.start.label + ' must be on or before ' + fields.end.label + '.'
  }
  const choices = fields.subtype?.choices
  if (choices && form.subtype && !choices.includes(form.subtype)) return 'Choose a listed value.'
  return ''
}

export function subtypeSuggestions(records: { type: string; subtype?: string }[], type: string): string[] {
  const values = new Map<string, string>()
  for (const r of records) {
    if (r.type !== type) continue
    const value = r.subtype?.trim()
    if (value && !values.has(value.toLowerCase())) values.set(value.toLowerCase(), value)
  }
  return [...values.values()].sort((a, b) => a.localeCompare(b, 'en-GB'))
}
