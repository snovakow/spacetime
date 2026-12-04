import type { BufferGeometry, Node, NodeMaterial } from 'three/webgpu'
import type { Figure } from '../kit/figure.ts'
import type { Motion } from '../kit/motion.ts'
import type { LookContext } from '../look.ts'

// A skin is what a look gives a crowd to be drawn with: its shapes, its motion and its poses. The crowd drawer
// draws every crowd the rules hold, units, bodies, shots and pickups, as one instanced draw for each skin and
// band, and a skin says only what one instance looks like

// What a shader knows of the instance it draws: one row of a crowd. They are the same nodes for every skin and
// band, read from the buffers the drawer writes when a step is taken
export interface InstanceNodes {
  // Where it stood a tick ago and where it stands, each s and x on the strip
  readonly last: Node<'vec2'>
  readonly now: Node<'vec2'>
  // Where it is drawn: the two mixed by how far the frame is past the last step
  readonly place: Node<'vec2'>
  // Its own phase of motion, 0 to 1, which it keeps while it lives
  readonly phase: Node<'float'>
  // Its strength, and its type: a unit's rank, a body's place in the level's cast, a pickup's tally
  readonly strength: Node<'float'>
  readonly type: Node<'float'>
  // Its four numbers of state, as the rules keep them: two of its own kind's, its mark, and the tick it was last
  // hit
  readonly state: Node<'vec4'>
}

// What the drawer makes one instanced draw from. The drawer gives the geometry its instances' buffers and lays
// each instance on the strip, so the material says how a shape is shaded and never where it stands
export interface CrowdShape {
  readonly geometry: BufferGeometry
  readonly material: NodeMaterial
  // A flat card, which the drawer turns to face the camera, as a sprite is. A shape stands in the strip's own
  // frame unless this is set
  readonly card?: boolean
}

export interface CrowdSkin {
  // The full shape, drawn in the near band. Its material may read the instance it draws
  near(context: LookContext, instance: InstanceNodes): CrowdShape
  // A simpler shape for the middle band. The near one is drawn there where this is left out
  middle?(context: LookContext, instance: InstanceNodes): CrowdShape
  // How every instance moves in the vertex stage, in every band: a vertex's place in its shape's own frame, as a
  // function of the game's time and the instance's own phase
  readonly motion?: Motion
  // Poses of the near shape, made in code, each with the near shape's own vertices moved. The near band blends
  // them for each instance by its phase
  poses?(context: LookContext): readonly BufferGeometry[]
  // A skeleton and its clips. Where one is given, the bodies of a group that stand in the near band are drawn in
  // step on it, as a squad
  readonly figure?: Figure
  // A second skin for a row whose mark is set, so that prey and threat differ in shape and not in colour alone.
  // It has a sprite of its own in the far band
  readonly marked?: CrowdSkin
}
