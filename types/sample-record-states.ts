import definitions from '../docs/features/records/states.json'
import type { RecordState } from './record-state'

// Sandbox and tests only. Runtime lookups always use the site's IDs.
export const sampleStates = definitions.map(({ RecordType, Name, Config }, index) => ({
  id: index + 1, type: RecordType, name: Name, config: Config,
})) as RecordState[]
