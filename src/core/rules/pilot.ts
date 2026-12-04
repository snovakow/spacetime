// Not built yet.
import type { Intent } from './run.ts'
import type { StepContext } from './step.ts'
import type { World } from './world.ts'

// What a scout writes for the pilot: each thing the mass would meet, where it stands, and what meeting it would
// give or cost
export interface Outlook {
  // How far along the strip a scout looks, in the strip's units, which sight shortens
  readonly reach: number
  // A thing at s and x, this wide across the strip. worth is the count that meeting it would give, or would
  // cost where it is below 0
  note(s: number, x: number, width: number, worth: number): void
}

// Steers for a run with nobody at it: towards the best in reach and away from the worst, or, seeking the worst,
// the other way about, to show that a level can be lost. It writes what it chooses into the intent
export const pilot: (world: World, context: StepContext, seek: 'best' | 'worst', intent: Intent) => void = () => {
  throw new Error('The pilot is not built yet')
}
