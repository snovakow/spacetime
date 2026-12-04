import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a verb is: what the mass does to what it meets. The phases ask a verb each of these, so that a later verb
// edits no phase
export interface Verb<S = {}, N extends object = {}> extends Built<S, N> {
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
  // What the mass does by itself, each tick
  act?(world: World, spec: S, numbers: N, context: StepContext): void
  // A unit meets a body
  touch?(world: World, unit: number, body: number, context: StepContext): void
  // The mass meets a blocker
  meet?(world: World, blocker: number, context: StepContext): void
  // Pure: what meeting a body or a blocker would give or cost in count, for the pilot
  weigh?(world: World, spec: S, target: { readonly body?: number; readonly blocker?: number }): number
}
