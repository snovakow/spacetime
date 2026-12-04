import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// All the drawing sees of an element: the shape it marks on the strip
export type Footprint = 'ring' | 'bar' | 'area' | 'line' | 'none'

// What an element is: something of the world a level places as a hazard, whether it harms or not
export interface Element<S = {}, N extends object = {}> extends Built<S, N> {
  readonly footprint: Footprint
  // Every tick while the hazard's own window of time is open
  step(world: World, hazard: number, spec: S, numbers: N, context: StepContext): void
  // Pure: what meeting the hazard would give or cost in count, for the pilot
  weigh?(world: World, hazard: number): number
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
}
