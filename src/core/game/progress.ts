// Not built yet.
import type { Kinds } from '../rules/registry.ts'
import type { Carried, Result } from '../rules/run.ts'
import type { Journey } from './journey.ts'

// What a player has done in a game, as it is saved
export interface Progress {
  // By level id, which is one of a kind across a game's journeys: the most stars a finish has won, and the
  // highest count a run has ended on
  readonly levels: Readonly<Record<string, { readonly stars: 0 | 1 | 2 | 3; readonly best: number }>>
  // What each journey's rules carry on: by journey id, then by the id of the level that left it. A level is
  // started with what the built level before it in its journey left, so a replay replaces what that level left,
  // and an earlier level starts without it
  readonly carried: Readonly<Record<string, Readonly<Record<string, Carried>>>>
  // The journeys whose endings have been shown in full, by id
  readonly endings: readonly string[]
}

// Nothing done yet. It cannot be changed: progress is made anew whenever a level ends
export const emptyProgress: Progress = Object.freeze({ levels: Object.freeze({}), carried: Object.freeze({}), endings: Object.freeze([]) })

// The progress with a level's result, and what its journey's rules carry on from it, laid in. Until it is built
// nothing is kept
export const record: (progress: Progress, journey: string, level: string, result: Result, carried: Carried) => Progress = () => emptyProgress

// What was saved, made whole against the game's journeys and the tables of kinds: defaults for whatever is
// missing or malformed. Until it is built nothing is read
export const parseProgress: (text: string | null, journeys: readonly Journey[], kinds: Kinds) => Progress = () => emptyProgress

// The progress as the text that is saved. Until it is built it is no text at all, which reads back as nothing done
export const writeProgress: (progress: Progress) => string = () => ''
