// Not built yet.
import type { CueLog } from './cues.ts'
import type { DeepPartial, Shown } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import type { JourneyRuleId, Kinds } from './registry.ts'
import type { Tuning } from './tuning.ts'
import type { World } from './world.ts'

// What whoever is playing asks for, a tick at a time
export interface Intent {
  // Where across the strip to steer to: -1 its left wall and 1 its right. It stays when let go
  steer: number
  // -1 to 1, and 0 when let go
  pace: number
}

export interface RunOptions {
  seed: number
  // 'worst' steers towards the worst in reach
  pilot?: boolean | 'worst'
  // The journey's own rules. One not built yet is passed over
  rules?: readonly JourneyRuleId[]
  // What they bring, by rule id
  carried?: Carried
  // The game's numbers. The level's own are laid over them, and both over the core's
  tuning?: DeepPartial<Tuning>
  // The game's words, laid over a kind's own names
  words?: Readonly<Record<string, string>>
  // The most bodies the run holds
  bodyCap?: number
  // The count the run starts at
  mass?: number
  // The sight the run starts with
  sight?: number
  // The registry's tables, unless a test hands its own
  kinds?: Kinds
}

export type Carried = Readonly<Record<string, unknown>>

export interface Result {
  finished: boolean
  count: number
  stars: 0 | 1 | 2 | 3
  ticks: number
  // The run's progress when it ended, 0 to 1 along its course
  progress: number
}

// One play of a level: its world, its clock, its cues and its seed. It plays a level over any tables, so a
// game's level and a test's own are played alike
export interface Run {
  readonly level: BuiltLevel<Specs>
  readonly seed: number
  // Only a step writes it
  readonly world: World
  // What its rules show for this run, in the game's words: what was carried in, and what the level has added
  shows(): readonly Shown[]
  readonly cues: CueLog
  // Fixed steps taken: the game's clock, which goes on after the result
  readonly tick: number
  // 0 to 1 past the last step, for the drawing to mix the last two by
  readonly alpha: number
  readonly count: number
  // 0 to 1 along the level's course: the strip, or out to a turn and back to its finish
  readonly progress: number
  readonly pace: number
  // Set once
  readonly result: Result | null
  // Takes the seconds as whole steps, a few at most, and gives how many it took. The only way a run moves
  advance(seconds: number, intent: Intent): number
  // What its rules let the player keep, once it has a result, already in the game's words
  offer(): readonly Shown[]
  // What its rules carry on
  carry(chosen: string | null): Carried
}

export const createRun: (level: BuiltLevel<Specs>, options: RunOptions) => Run = () => {
  throw new Error('The run is not built yet')
}

// A run played to its result, with the pilot unless the options say otherwise
export const playThrough: (level: BuiltLevel<Specs>, options: RunOptions) => Result = () => {
  throw new Error('The run is not built yet')
}
