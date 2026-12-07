// Not built yet.
import { Object3D } from 'three/webgpu'
import type { Drawing, LookContext } from '../look.ts'

// A large piece of scenery: one of the few things of a look that are big enough to be worth several forms, a
// full one near the camera and simpler ones further off. Until it is built it draws nothing

// One form of a piece, and how far from the camera it is drawn from, in the strip's units
export interface Level {
  readonly object: Object3D
  readonly from: number
}

export interface Options {
  // Its forms, the fullest first, which is drawn from no distance at all
  readonly levels: readonly Level[]
  // Where it stands on the strip, which may lie past the strip's own edges, and how high over it
  readonly s: number
  readonly x: number
  readonly height?: number
  // How far it is turned about its own upright, in radians
  readonly turn?: number
}

// The piece as a part's drawing, which a part gives back as it is or adds to its own. It takes the geometries
// and the materials of its forms down with itself, and the stage counts which form it stands at
export const piece: (context: LookContext, options: Options) => Drawing = () => ({ object: new Object3D(), dispose() {} })
