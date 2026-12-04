// Not built yet.
import type { MakeActions } from '../store.ts'

// Travel between levels: the title, a map, the passage into a level and a journey's ending. They are written
// whole with the maps they serve
export interface TravelActions {
  toTitle(): void
  // The map of one of the game's ideas, by its id
  toMap(idea: string): void
  // The id of the level that follows the one in hand, or null where none does
  following(): string | null
  // On to what follows: the passage into the next level, or the journey's ending
  next(): void
  // Past the sequence that is playing, where it may be skipped
  skip(): void
  // The sequence that was playing has played out
  ended(): void
  // Plays a journey's ending, by the journey's id
  ending(journey: string): void
}

export const travel: MakeActions<TravelActions> = () => ({ actions: { toTitle() {}, toMap() {}, following: () => null, next() {}, skip() {}, ended() {}, ending() {} } })
