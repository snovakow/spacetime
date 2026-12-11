import type { SoundPalette } from '../audio/palette.ts'
import type { Look } from '../render/look.ts'

// A game's looks are loaders, one a look, so that a page carries only what it shows. A look is loaded when it is
// first needed, as its level's card first opens or as a run of its level is made where the card is passed over,
// and is kept from then on: a level opened or played again is drawn in its look at once. Until a look has come,
// and where none does, its level is drawn plain. A look is also loaded as a passage into its level, or an ending
// that names it, begins: the sequence is given no time until that look has come and been drawn once

// What a look's file exports: the look, and the sound palette of the file beside it
export interface LookModule {
  default: Look
  sound?: SoundPalette
}

// A game's loaders, by the keys its levels name their looks by
export type LookLoaders = Readonly<Record<string, () => Promise<LookModule>>>

// The looks of the game on the page, loaded and kept
export interface Looks {
  // The key of the core's own look, where the core's own small game is on the page: its level names no look, so
  // the shell asks by this wherever a level names none. On a game's page there is none, and such a level is
  // drawn plain
  readonly own: string | undefined
  // The look kept under a key, or null where it is not loaded
  held(key: string): LookModule | null
  // Loads the look under a key, once, and keeps it. It gives null where the game has no loader under that key or
  // the loading failed, and the level is then drawn plain
  load(key: string): Promise<LookModule | null>
}

// Whether what a loader gave is a look's file: a look at its default, which has at least its id
function isLookModule(given: unknown): given is LookModule {
  if (typeof given !== 'object' || given === null || !('default' in given)) return false
  const look = given.default
  return typeof look === 'object' && look !== null && 'id' in look && typeof look.id === 'string'
}

// The looks of a game's loaders. proof says the core's own small game is on the page, whose look is the core's
// own: it is loaded like any other, only when it is asked for, whatever key it is asked by
export const createLooks: (loaders: LookLoaders | undefined, proof: boolean) => Looks = (loaders, proof) => {
  const kept = new Map<string, LookModule>()
  // The loads under way, so that a look asked for twice before it has come is fetched once
  const asked = new Map<string, Promise<LookModule | null>>()

  const loaderOf = (key: string): (() => Promise<LookModule>) | null => {
    if (proof) return () => import('../render/looks/proof.ts')
    return loaders && Object.hasOwn(loaders, key) ? loaders[key] : null
  }

  return {
    own: proof ? 'proof' : undefined,
    held: (key) => kept.get(key) ?? null,
    load(key) {
      const held = kept.get(key)
      if (held) return Promise.resolve(held)
      const under = asked.get(key)
      if (under) return under
      const loader = loaderOf(key)
      if (!loader) {
        console.warn(`There is no look '${key}' to load, and its level is drawn plain.`)
        return Promise.resolve(null)
      }
      // A load that fails is not kept, so the look is asked for again the next time it is needed: a page that
      // lost its network for a moment is not left plain for good
      const coming = new Promise<unknown>((resolve) => resolve(loader()))
        .then((given) => {
          if (!isLookModule(given)) throw new Error('Its file exports no look.')
          kept.set(key, given)
          return given
        })
        .catch((error: unknown) => {
          console.warn(`The look '${key}' could not be loaded, and its level is drawn plain:`, error)
          return null
        })
        .finally(() => asked.delete(key))
      asked.set(key, coming)
      return coming
    },
  }
}
