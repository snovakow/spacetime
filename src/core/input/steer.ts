// Not built yet.
import type { Intent } from '../rules/run.ts'

// Steering is one finger: a drag across the stage's wrapper steers, and one up or down it is the pace's gesture.
// The keys do the same. It listens to the wrapper's own pointer events, so nothing of the scene is picked
export interface Steer {
  // What the player asks for now, which the one frame hands to the run. One object, written as the player moves
  readonly intent: Intent
  // Whether the player has steered since it was made, by pointer or by key
  readonly steered: boolean
  // Listens on the stage's wrapper, and to the keys, and gives the way to stop listening
  attach(wrapper: HTMLElement): () => void
  // Moves the intent on by a frame's seconds: a key that is held steers at a steady rate, and the pace's gesture
  // falls back to nothing once let go
  update(seconds: number): void
  // Steers for the strip's middle again, and lets the pace go: asked as a run begins
  reset(): void
}
