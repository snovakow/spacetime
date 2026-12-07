import { Object3D } from 'three/webgpu'
import type { LookContext } from '../look.ts'

// The props are the things a level has few of: gates, walls, blockers, hazards, set pieces and a boss. Each is
// drawn from the rules' own list by the skin a look gives it, or by its drawer's plain form

// What a skin builds for one list of the rules. T is the state the rules keep of one thing of that list; what
// the level's data says of the same thing is found at the same place in the level's own list, which the context
// holds
export interface Prop<T> {
  readonly object: Object3D
  // One thing of the list as it stands, asked when a step is taken
  set(index: number, item: T): void
  // How many of the list are drawn: the first this many
  show(count: number): void
  // Where one thing is drawn in this frame, for the few the drawer carries with the mass between two steps: a
  // blocker that rides, and the set piece it frees. A skin without this draws such a thing where the last step
  // left it
  move?(index: number, s: number, x: number): void
  // How much is left of the binding that holds one thing, for a thing that something else of the level holds
  // until it is worn through, as a blocker holds the set piece it frees: 1 while the binding is whole, less as
  // it is worn, 0 once it is broken, and 1 again where it is tied again. It is told when a step is taken, after
  // set, and never of a thing that nothing holds. The view of the run holds no blocker's count, so this is the
  // only way a skin hears of it: with it a skin shows a fall or a helper coming before the binding breaks, and a
  // skin without it shows nothing of the binding
  bound?(index: number, left: number): void
  // Each frame, from the context's view of the run. A figure's mixer is the skin's own, stepped here by the
  // game's ticks
  update?(): void
  dispose(): void
}

// A skin for the things of one list: a recipe, which the stage builds for the renderer it has, with room for as
// many as the level holds
export type PropSkin<T> = (context: LookContext, capacity: number) => Prop<T>

// The plain form of a prop that is not built yet, which draws nothing
export const stubSkin: PropSkin<unknown> = () => ({ object: new Object3D(), set() {}, show() {}, dispose() {} })
