// Not built yet.
import type { SpecOf } from '../rules/kind.ts'
import type { beats } from './registry.ts'
import type { Tableau } from './tableau.ts'

// One beat of a step, by its id, with that beat's own data beside it
export type Beat = SpecOf<typeof beats>

// One step of a sequence: the beats that play through it, together, for its length. One type for a passage and an
// ending. A step that spans powers of ten may be timed a power at a time, by ticksAPower times the powers its
// beats span; one held waits for a press
export interface Step {
  readonly ticks?: number | 'hold'
  readonly ticksAPower?: number
  readonly beats: readonly Beat[]
}

// A sequence is what plays between levels or at an ending: steps in order, each a length in ticks and the beats
// that play through it. It is pure and keeps the only time there is while it plays, so the stage and the page
// both draw from its one timeline. This is all the stage, the store and the one frame read of a sequence in play;
// its steps, its beats and what each beat's own view draws come with the player
export interface SequencePlay {
  // Fixed steps taken: the game's clock while a sequence plays
  readonly tick: number
  // 0 to 1 past the last step, for the drawing to mix the last two by
  readonly alpha: number
  // What the stage draws at this tick. One object, written anew at every step
  readonly tableau: Tableau
  // Set once its last step has played, or it was skipped
  readonly done: boolean
  // Takes the seconds as whole steps, a few at most, and gives how many it took. The only way a sequence moves
  advance(seconds: number): number
  // Ends it at once, where it may be skipped
  skip(): void
}
