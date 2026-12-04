import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a prey rule is: which bodies the mass may take in, and which it loses to
export interface PreyRule<S = {}, N extends object = {}> extends Built<S, N> {
  // Each tick, where the rule sets marks on bodies
  step?(world: World, spec: S, numbers: N, context: StepContext): void
  isPrey(world: World, body: number, spec: S): boolean
  // Pure: what meeting the body would give or cost in count, for the pilot
  weigh?(world: World, body: number, spec: S): number
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
}
