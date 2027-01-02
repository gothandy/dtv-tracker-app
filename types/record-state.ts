import { RULE_STATES } from './record-types';

interface Variant {
  label: string;
  style?: string;
}

export interface RecordState {
  id: number;
  type: string;
  name: string;
  config?: {
    display?: { stateDate?: Variant; beforeEnd?: Variant; afterEnd?: Variant };
    entryIcon?: { name: string; logic: 'Between' | 'Missing' | 'Current' };
  };
}

/** A State's style: Active (green), Info (gold), Warn (dirt); none = Default (sand). */
export type RecordStateStyle = 'active' | 'info' | 'warn';

const STYLES: Record<string, RecordStateStyle> = { Active: 'active', Info: 'info', Warn: 'warn' };

/** Dates are UK calendar days. The last day of a period is inclusive. */
export function recordDisplay(state: RecordState, end: string | undefined, onDate: string) {
  const display = state.config?.display;
  const useEnd = !!display?.beforeEnd;
  const variant = useEnd
    ? (end && onDate > end.slice(0, 10) ? display.afterEnd : display.beforeEnd)
    : display?.stateDate;
  return {
    label: variant?.label || state.name,
    style: variant?.style ? STYLES[variant.style] : undefined,
    displayDate: useEnd && end ? end : undefined,
  };
}

/** The Types in the States list, in the order their first State was added (by ID). */
export function stateTypes(states: RecordState[]): string[] {
  return [...new Set([...states].sort((a, b) => a.id - b.id).map(s => s.type).filter(Boolean))];
}

/** A Type's States, in the order they were added (by ID): what Add and Edit offer. */
export function statesOfType(states: RecordState[], type: string): RecordState[] {
  return states.filter(s => s.type === type).sort((a, b) => a.id - b.id);
}

export function dateLabel(state: RecordState | undefined): string {
  return state?.config?.display?.stateDate?.label || 'Date';
}

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

/** Records store calendar days. An explicitly empty display date means End is unknown. */
export function recordDateText(record: { displayDate?: string; date?: string }): string {
  const day = (record.displayDate ?? record.date)?.slice(0, 10);
  if (!day) return '';
  const date = new Date(day);
  return Number.isNaN(date.getTime()) ? '' : shortDate.format(date);
}

/** Both the API and the list use UK days, the original instant and finally the item ID. */
export function compareRecordDates(
  a: { id: number; date?: string; decisionTime?: number },
  b: { id: number; date?: string; decisionTime?: number },
): number {
  const dayA = a.date?.slice(0, 10) ?? '';
  const dayB = b.date?.slice(0, 10) ?? '';
  if (dayA !== dayB) return dayA < dayB ? -1 : 1;
  return (a.decisionTime ?? 0) - (b.decisionTime ?? 0) || a.id - b.id;
}

/** Check one Profile's admission periods. A meeting on a boundary day needs evidence of timing. */
export function membershipStanding(records: { type: string; stateName: string; start?: string; end?: string }[], day: string) {
  let active = 0;
  let needsReview = false;
  for (const record of records) {
    if (record.type !== RULE_STATES.member.type) continue;
    const state = record.stateName;
    if (state !== RULE_STATES.member.name && state !== 'End') continue;
    const start = record.start?.slice(0, 10);
    const end = record.end?.slice(0, 10);
    if (!start || (state === 'End' && !end) || (end && end < start)) {
      needsReview = true;
      continue;
    }
    if (day === start || day === end) needsReview = true;
    if (day >= start && (!end || day < end)) active++;
  }
  return { isMember: active > 0, needsReview: needsReview || active > 1 };
}
