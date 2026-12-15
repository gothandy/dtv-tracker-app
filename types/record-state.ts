interface Variant {
  label: string;
  style?: string;
}

export interface RecordState {
  id: number;
  type: string;
  name: string;
  previous?: string;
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
    displayDate: useEnd ? end || '' : undefined,
  };
}

export function canChooseState(state: RecordState, saved?: string): boolean {
  return !state.previous || state.previous === saved || state.name === saved;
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
