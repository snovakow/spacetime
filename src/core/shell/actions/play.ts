// Not built yet.
import type { Result } from '../../rules/run.ts'
import type { MakeActions } from '../store.ts'

// Play: a run begun, and a run ended
export interface PlayActions {
  // Makes a run of one of the game's levels, by its id, as the game's manifest starts it, and goes to play
  play(level: string): void
  // Takes a run's result, once: what it won is kept and saved, and the page goes to the result
  finish(result: Result): void
}

export const play: MakeActions<PlayActions> = () => ({ actions: { play() {}, finish() {} } })
