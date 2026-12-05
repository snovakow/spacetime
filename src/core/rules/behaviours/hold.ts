import type { Behaviour } from './behaviour.ts'

// A body that holds stands where it was placed, and is met only by a mass that comes to it
export const hold: Behaviour = {
  built: true,
  tuning: {},
  move() {},
}
