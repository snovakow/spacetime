// Not built yet.
import { Object3D } from 'three/webgpu'
import type { BufferGeometry, NodeMaterial } from 'three/webgpu'
import type { Drawing, LookContext } from '../look.ts'

// Scattered scenery: one shape or a few, laid many times beside the strip or along it, as a forest or a field of
// rock. One shape is drawn as one instanced mesh, and several as one batched mesh, so a scatter is one draw
// whatever its count. Until it is built it draws nothing

// Where one of the scattered things stands. The maker hands one of these to be filled, and keeps none of it
export interface Place {
  // Its place on the strip, which may lie past the strip's own edges, and how high over it
  s: number
  x: number
  height: number
  // How far it is turned about its own upright, in radians, and a factor on its size
  turn: number
  scale: number
  // Which of the shapes it is, by its place among them
  shape: number
}

export interface Options {
  // The shapes, each standing on its own origin with y up. They share the one material
  readonly shapes: readonly BufferGeometry[]
  readonly material: NodeMaterial
  // How many are laid at the full tier. A lower tier lays the first so many of them, by its own share
  readonly count: number
  // Fills in where one of them stands, by its index: the same place for the same index, whenever it is asked
  place(index: number, out: Place): void
}

// The scenery as a part's drawing, which a part gives back as it is or adds to its own. It takes its shapes and
// its material down with itself
export const lay: (context: LookContext, options: Options) => Drawing = () => ({ object: new Object3D(), dispose() {} })
