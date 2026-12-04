import type { Built } from '../kind.ts'
import type { Level, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a set piece is: one large thing a level places, which stands armed until a blocker's breaking or a turn
// sets it acting
export interface SetPieceKind<S = {}, N extends object = {}> extends Built<S, N> {
  // Every tick, whatever its stage
  step(world: World, piece: number, spec: S, numbers: N, context: StepContext): void
  // Pure: what meeting the piece would give or cost in count, for the pilot
  weigh?(world: World, piece: number): number
  // Every fault in its data for the piece at this place in the level's list, in words
  validate?(spec: S, piece: number, level: Level<Specs>, kinds: Kinds): readonly string[]
}
