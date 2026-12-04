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

// What a player has before they change anything
export const defaultSettings: Readonly<Settings> = Object.freeze({ version: 1, sound: true, haptics: true, quality: 'auto', reduceMotion: 'system' })

const qualities: readonly (Tier | 'auto')[] = ['auto', 'phone', 'mid', 'full']

// The text read, as JSON, or nothing where it is none
function parsed(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// What was saved, made whole: defaults for whatever is missing or malformed. Text that is not the settings at
// all, or settings of a version this does not know, is taken as nothing saved
export const readSettings: (slot: Slot) => Settings = (slot) => {
  const settings: Settings = { ...defaultSettings }
  const saved = parsed(slot.read())
  if (typeof saved !== 'object' || saved === null || !('version' in saved) || saved.version !== 1) return settings
  if ('sound' in saved && typeof saved.sound === 'boolean') settings.sound = saved.sound
  if ('haptics' in saved && typeof saved.haptics === 'boolean') settings.haptics = saved.haptics
  if ('quality' in saved) settings.quality = qualities.find((one) => one === saved.quality) ?? settings.quality
  if ('reduceMotion' in saved && (typeof saved.reduceMotion === 'boolean' || saved.reduceMotion === 'system')) settings.reduceMotion = saved.reduceMotion
  return settings
}

// Saves them, and says whether they were kept
export const writeSettings: (slot: Slot, settings: Settings) => boolean = (slot, settings) => {
  const { version, sound, haptics, quality, reduceMotion } = settings
  return slot.write(JSON.stringify({ version, sound, haptics, quality, reduceMotion }))
}

// Whether motion is stilled: by the flag of the page's address where it is given, then by the setting, then by
// the system
export const stillMotion: (settings: Settings, flag: 'reduce' | 'full' | null, system: boolean) => boolean = (settings, flag, system) => {
  if (flag !== null) return flag === 'reduce'
  return settings.reduceMotion === 'system' ? system : settings.reduceMotion
}
