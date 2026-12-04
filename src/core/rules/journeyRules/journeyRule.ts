import type { Built, Naming, Shown } from '../kind.ts'
import type { Result } from '../run.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'

// What a journey rule is: what a journey carries from one level to the next, and what it does with it in play.
// C is what it carries, which the saved progress keeps by level, and N its own numbers
export interface JourneyRule<C = unknown, N extends object = {}> extends Built<{}, N> {
  // What a new journey carries
  fresh(): C
  // What was saved, made whole: defaults for whatever is missing or malformed
  parse(saved: unknown): C
  // Shapes a level's start from what the level before it left
  begin?(world: World, carried: C, numbers: N, context: StepContext): void
  // Each tick
  step?(world: World, numbers: N, context: StepContext): void
  // What the result lets the player keep, already in the game's words
  offer?(world: World, result: Result, context: StepContext): readonly Shown[]
  // What is carried on from this level
  end?(carried: C, world: World, result: Result, chosen: string | null, numbers: N): C
  // What a card and a map show of it; with the world, in play: what was carried in and what the level has added
  shows?(carried: C, naming: Naming, world?: World): readonly Shown[]
}
