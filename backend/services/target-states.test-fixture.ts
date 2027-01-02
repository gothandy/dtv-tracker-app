import definitions from '../../docs/features/records/states.json'
import type { RecordState } from '../../types/record-state'

// Test IDs only. The application resolves actual IDs from the site's States list.
export const targetStates = definitions.map(({ RecordType, Name, Config }, index) => ({
  id: index + 1, type: RecordType, name: Name, config: Config,
})) as RecordState[]
