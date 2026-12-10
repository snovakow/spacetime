import type { Level } from '../rules/level.ts'
import type { JourneyRuleId } from '../rules/registry.ts'
import type { Step } from './sequence.ts'

// A journey is one line of a game's levels, played by rules of its own, standing on one of its game's axes. What
// it names beside its levels is what its map draws: its span and its rungs, its marks and stretches, and the
// passage and the ending that play between and after its levels
export interface Journey {
  readonly id: string
  readonly name: string
  // A line under its name, on the title and its map
  readonly line?: string
  // The rules it plays by, by id, in the order they act. Their code is the core's
  readonly rules: readonly JourneyRuleId[]
  // In the order they are played. One with nothing to play yet is among them all the same, so that it can be
  // shown named and locked
  readonly levels: readonly Level[]
  // The id of the axis its levels stand on, among its game's
  readonly along?: string
  // How far its map reaches on that axis, where its end is none for a map that does not end, and the place it is
  // measured from
  readonly span?: { readonly from: number; readonly to: number | null; readonly home: number }
  // A level stands at its coordinate times this, as a level on a ladder of clocks stands at the time it spans
  readonly levelSpan?: number
  // Named stretches of the axis. They may overlap, and may hold no level; one may be a horizon that no scrolling
  // brings nearer
  readonly rungs?: readonly Rung[]
  readonly marks?: readonly Mark[]
  readonly stretches?: readonly Stretch[]
  // Whether its map turns a hand at each power of ten, at the rate that power's clock gives
  readonly hands?: boolean
  // What plays between one of its levels and the next
  readonly passage?: Passage
  // What a level shows of its clock in play: the axis the clock is read from, and the marks it is read against
  readonly dials?: { readonly clock: string; readonly marks: readonly string[] }
  // What plays once the journey is done
  readonly ending?: Ending
}

export type Rung = { readonly id: string; readonly name: string } & ({ readonly from: number; readonly to: number } | { readonly horizon: true })

// A named place on the axis. One with no source is not drawn
export interface Mark {
  readonly id: string
  readonly name: string
  readonly at: number
  readonly source?: string
  readonly line?: string
}

// A named span of the axis, each end with its own source. An end with none is not drawn
export interface Stretch {
  readonly name: string
  readonly from: number
  readonly to: number
  readonly fromSource?: string
  readonly toSource?: string
}

// The steps between two levels, along an axis. A beat that runs between two places leaves them out here, and they
// are filled from the two levels' places as the passage begins
export interface Passage {
  readonly along: string
  readonly steps: readonly Step[]
}

// The steps once a journey is done. It may name a look to be drawn in, and may be skipped always or only after its
// first showing
export interface Ending {
  readonly name: string
  readonly rung?: string
  readonly look?: string
  // The id of the level it opens after, or 'last-built' for the journey's last built level, whichever that is
  readonly opensAfter: string
  readonly skip: 'after-first' | 'always'
  readonly steps: readonly Step[]
}

// A journey's file exports what this returns, so that a key the type does not hold is refused
export function defineJourney(journey: Journey): Journey {
  return journey
}
