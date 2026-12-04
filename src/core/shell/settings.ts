// Not built yet.
import type { Tier } from '../render/quality.ts'
import type { Slot } from './storage.ts'

// The settings every game on a site shares
export interface Settings {
  readonly version: 1
  sound: boolean
  haptics: boolean
  // A tier pinned, or the governor's own choice
  quality: Tier | 'auto'
  // Whether motion is stilled, or the system's own setting is followed
  reduceMotion: boolean | 'system'
}

// What was saved, made whole: defaults for whatever is missing or malformed
export const readSettings: (slot: Slot) => Settings = () => {
  throw new Error('The settings are not built yet.')
}

// Saves them, and says whether they were kept
export const writeSettings: (slot: Slot, settings: Settings) => boolean = () => {
  throw new Error('The settings are not built yet.')
}

// Whether motion is stilled: by the flag of the page's address where it is given, then by the setting, then by
// the system
export const stillMotion: (settings: Settings, flag: 'reduce' | 'full' | null, system: boolean) => boolean = () => {
  throw new Error('The settings are not built yet.')
}
