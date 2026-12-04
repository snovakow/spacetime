import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// A way a gate is offered: moving, as one of a pair, or for a while. A gate may be offered in several ways at
// once, each under its own id in the gate's data
export interface GateWay<S = {}, N extends object = {}> extends Built<S, N> {
  // Whether the gate is on offer this tick
  offered?(world: World, gate: number, spec: S, context: StepContext): boolean
  // Where the gate stands this tick
  move?(world: World, gate: number, spec: S, numbers: N, context: StepContext): void
  // What taking the gate does besides, as to the other of its pair
  taken?(world: World, gate: number, spec: S, context: StepContext): void
  // Every fault in its data for the gate at this place in the level's list, in words
  validate?(spec: S, gate: number, level: Level<Specs>, kinds: Kinds): readonly string[]
}
