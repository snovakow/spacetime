import type { Node, Vector3 } from 'three/webgpu'
import type { Built } from '../../rules/kind.ts'
import type { Strip } from '../../rules/strip.ts'

// The rules hold a flat strip, s along it and x across it, and no curve. The drawing bends it: a strip's shape is
// the one mapping from a place on the strip to the world, the same on the CPU and in a shader, so that what the
// rig places on the CPU and what the crowd places in the vertex stage stand on one line

// The strip's own frame at a place on it: where that place is in the world, and three directions of length one.
// A shape stood on the strip has its x across it, its y up off it and its z towards the strip's near end, which
// is against along, so that a shape made facing its own z faces the rig
export interface StripFrame {
  readonly origin: Vector3
  // Towards the strip's right, the way x grows
  readonly across: Vector3
  // Off the strip's surface, the way a height grows
  readonly up: Vector3
  // Towards the strip's far end, the way s grows
  readonly along: Vector3
}

// The same frame in a shader
export interface StripFrameNodes {
  readonly origin: Node<'vec3'>
  readonly across: Node<'vec3'>
  readonly up: Node<'vec3'>
  readonly along: Node<'vec3'>
}

export interface StripShape {
  // Where a place on the strip is in the world: s along it, x across it, and a height off its surface. Writes
  // out and gives it back
  place(s: number, x: number, height: number, out: Vector3): Vector3
  // The strip's frame at a place on it. Writes out and gives it back
  frame(s: number, x: number, out: StripFrame): StripFrame
  // The same two in a shader, for a place that is itself worked out there. They agree with the two above on
  // both backends
  placeNode(s: Node<'float'>, x: Node<'float'>, height: Node<'float'>): Node<'vec3'>
  frameNode(s: Node<'float'>, x: Node<'float'>): StripFrameNodes
  // A bent shape may hold a texture of its sampled frames
  dispose(): void
}

// What a kind of strip is: one way of bending a level's strip into the world. S is the data a look gives it
// beside its id. Its numbers are its own, since nothing gathers them
export interface StripKind<S = {}, N extends object = {}> extends Built<S, N> {
  // The shape of a level's strip
  shape(spec: S, strip: Strip, numbers: N): StripShape
}
