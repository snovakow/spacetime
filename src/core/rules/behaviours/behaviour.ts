import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a behaviour is: how a body of a level's cast moves, a tick at a time
export interface Behaviour<S = {}, N extends object = {}> extends Built<S, N> {
  move(world: World, body: number, spec: S, numbers: N, context: StepContext): void
  // Pure: what meeting the body would give or cost in count, for the pilot
  weigh?(world: World, body: number): number
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
}
