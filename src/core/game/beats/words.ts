import type { BeatKind } from './beat.ts'

// A line of the game's own words, shown on the page by its key. The core holds no words of its own for it, so a
// game that gives none under the key shows none. It leaves the picture to the beats beside it
export interface WordsSpec {
  readonly key: string
}

// What its view draws: the key of the line, among the game's words
export type WordsView = string

export const words: BeatKind<WordsSpec, WordsView> = {
  built: true,
  tuning: {},
  write: (spec) => spec.key,
}
