// Not built yet.
import type { Node } from 'three/webgpu'
import type { InstanceNodes } from '../crowd/skin.ts'
import type { LookContext } from '../look.ts'

// A motion moves every instance of a crowd in the vertex stage, which is the cheapest motion there is: no buffer
// is written for it. It gives a vertex's place in its shape's own frame, x across the strip, y up off it and z
// towards the strip's near end, from the vertex's place at rest, the instance it belongs to and the game's time,
// which the context's nodes hold. This file holds what a motion is; the motions a skin may call come with the
// stage
export type Motion = (instance: InstanceNodes, context: LookContext) => Node<'vec3'>
