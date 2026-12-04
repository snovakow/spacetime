// Not built yet.
import type { Settings } from '../settings.ts'
import type { MakeActions } from '../store.ts'

// A level's own screens: its card, its pause and its result. They are written whole with the screens they serve
export interface LevelActions {
  // Opens a level's card, by its id, and loads its look
  open(level: string): void
  // From the card, to play
  start(): void
  pause(): void
  resume(): void
  // The level in hand again, from its start
  retry(): void
  // What the player keeps of what the result offers, by its id, or null for none of it
  keep(chosen: string | null): void
  // Lays some settings over those held, and saves them
  change(settings: Partial<Settings>): void
}

export const level: MakeActions<LevelActions> = () => ({ actions: { open() {}, start() {}, pause() {}, resume() {}, retry() {}, keep() {}, change() {} } })
