import type { Built, Naming } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a gate kind is: its arithmetic and its label, and whatever else it does when it is taken
export interface GateKind<S = {}, N extends object = {}> extends Built<S, N> {
  // The count after the gate, from the count before it
  apply(count: number, spec: S, numbers: N): number
  // All that is drawn on the gate: its sum, or a name
  label(spec: S, naming: Naming): string
  // Asked on the tick the gate is taken, of a kind that does more than change the count
  take?(world: World, gate: number, spec: S, numbers: N, context: StepContext): void
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
}
