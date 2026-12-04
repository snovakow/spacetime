import type { Level } from '../rules/level.ts'
import type { JourneyRuleId } from '../rules/registry.ts'

// A journey is one line of a game's levels, played by rules of its own. This is its first form: who it is, the
// rules it plays by and its levels. Where it stands on its game's axes, its marks, its passage and its ending
// come with the maps that draw them
export interface Journey {
  readonly id: string
  readonly name: string
  // The rules it plays by, by id, in the order they act. Their code is the core's
  readonly rules: readonly JourneyRuleId[]
  // In the order they are played. One with nothing to play yet is among them all the same, so that it can be
  // shown named and locked
  readonly levels: readonly Level[]
}

// A journey's file exports what this returns, so that a key the type does not hold is refused
export function defineJourney(journey: Journey): Journey {
  return journey
}
