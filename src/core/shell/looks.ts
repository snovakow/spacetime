// Not built yet.
import type { SoundPalette } from '../audio/palette.ts'
import type { Look } from '../render/look.ts'

// A game's looks are loaders, one a look, so that a page carries only what it shows: a look is loaded when it is
// first needed, and kept. Until that is built no look is loaded, and everything is drawn plain

// What a look's file exports: the look, and the sound palette of the file beside it
export interface LookModule {
  default: Look
  sound?: SoundPalette
}

// A game's loaders, by the keys its levels name their looks by
export type LookLoaders = Readonly<Record<string, () => Promise<LookModule>>>

// The looks of the game on the page, loaded and kept
export interface Looks {
  // The look kept under a key, or null where it is not loaded
  held(key: string): LookModule | null
  // Loads the look under a key, once, and keeps it. It gives null where the game has no loader under that key or
  // the loading failed, and the level is then drawn plain
  load(key: string): Promise<LookModule | null>
}

// The looks of a game's loaders. proof says the core's own small game is on the page, whose look is the core's own
export const createLooks: (loaders: LookLoaders | undefined, proof: boolean) => Looks = () => ({
  held: () => null,
  load: () => Promise.resolve(null),
})
