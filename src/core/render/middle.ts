import type { Frame, Triple } from './strip/path.ts'

// Where the tableau stands. A passage or an ending draws its small picture about the point where the rig's middle
// line of sight meets the strip, so that what stands there stands at the middle of the picture, inside the frames
// the page draws about that middle. That point is read from the camera as the rig has posed it and from the strip's
// shape, and so are the place the middle unit stands on for its own middle to lie on that line, and how far a mass
// may reach about it and still be seen whole. This file imports no package, so its arithmetic is tested: the
// tableau's drawer hands it the camera's numbers and the shape in hand

// A strip as this file reads it: its frame at a place on it, s along it and x across it. Writes out and gives it
// back, as a strip's shape does
export interface Sampled<F extends Frame> {
  frame(s: number, x: number, out: F): F
}

// The camera as the rig posed it: where it stands; the directions, each of length one, that are right, up and ahead
// in its picture; and the tangents of half its angle of view across the picture and up it
export interface Eye {
  readonly at: Triple
  readonly right: Triple
  readonly up: Triple
  readonly ahead: Triple
  wide: number
  high: number
}

// How far into the picture a mass is kept, as a share of the way from the picture's middle to each edge. What is
// left is room for the units' hops and their outlines
export const margin = 0.9

// The steps the search for a place takes at most, and the change in a step that counts as none
const most = 16
const settled = 1e-9

// Writes a direction of length one
function set(to: Triple, x: number, y: number, z: number): void {
  const length = Math.sqrt(x * x + y * y + z * z)
  to.x = x / length
  to.y = y / length
  to.z = z / length
}

// Reads the eye from a camera's matrices, each as its sixteen numbers in three's order, column by column: the world
// matrix it was posed by, and a perspective projection. A camera looks down its own -z. Writes out and gives it back
export function eyeOf<E extends Eye>(world: ArrayLike<number>, projection: ArrayLike<number>, out: E): E {
  out.at.x = world[12]
  out.at.y = world[13]
  out.at.z = world[14]
  set(out.right, world[0], world[1], world[2])
  set(out.up, world[4], world[5], world[6])
  set(out.ahead, -world[8], -world[9], -world[10])
  out.wide = 1 / projection[0]
  out.high = 1 / projection[5]
  return out
}

// The place on the strip whose point, lifted this far off it, lies on the eye's middle line of sight: lifted along
// the strip's own up there, or, for a card, which faces the eye, along the eye's up. Lifted by nothing, it is the
// point where that line meets the strip. It is found from the strip's start a step at a time, each step solving
// where the line meets the plane of the frame in hand, which on a flat strip is the place itself. Writes s, x and
// how far along the line from the eye the point lies into out, and gives false, writing nothing, where the line
// runs along the strip or away from it
export function meet<F extends Frame>(strip: Sampled<F>, eye: Eye, lift: number, card: boolean, frame: F, out: Float64Array): boolean {
  const from = eye.at
  const toward = eye.ahead
  let s = 0
  let x = 0
  let t = 0
  for (let step = 0; step < most; step++) {
    strip.frame(s, x, frame)
    const { origin, across, up, along } = frame
    const lifted = card ? eye.up : up
    const falls = toward.x * up.x + toward.y * up.y + toward.z * up.z
    if (falls > -1e-9) return false
    // From the lifted point to the line's point at t, then the step along the line that brings it onto the plane
    // of the frame, and that step's move along the strip and across it
    const rx = from.x + toward.x * t - origin.x - lifted.x * lift
    const ry = from.y + toward.y * t - origin.y - lifted.y * lift
    const rz = from.z + toward.z * t - origin.z - lifted.z * lift
    const dt = -(rx * up.x + ry * up.y + rz * up.z) / falls
    const wx = rx + toward.x * dt
    const wy = ry + toward.y * dt
    const wz = rz + toward.z * dt
    const ds = wx * along.x + wy * along.y + wz * along.z
    const dx = wx * across.x + wy * across.y + wz * across.z
    s += ds
    x += dx
    t += dt
    if (Math.abs(ds) + Math.abs(dx) + Math.abs(dt) < settled) break
  }
  out[0] = s
  out[1] = x
  out[2] = t
  return true
}

// The most one edge of the picture allows a reach out from a point: where the point at reach r lies p + r d along
// one of the eye's directions and q + r e ahead of it, and must stay within share times its distance ahead.
// Infinity where it never leaves, and 0 where it is outside already
function bound(p: number, d: number, q: number, e: number, share: number): number {
  const room = share * q - p
  if (room < 0) return 0
  const leaves = d - share * e
  return leaves > 0 ? room / leaves : Infinity
}

// How far from a place on the strip a mass may reach along the strip and across it, in the world's measure, with
// every unit of its rim inside the picture by the margin. Each unit stands on the strip in the frame at that place,
// as a box in its own measure scaled by the picture's size: x across the strip, y up off it and z towards its near
// end, or, for a card, x and y along the eye's right and up. The rim is read in so many directions round the place
export function reach(eye: Eye, frame: Frame, box: { readonly min: Triple; readonly max: Triple }, scale: number, card: boolean, directions: number): number {
  const { origin, across, up, along } = frame
  const right = card ? eye.right : across
  const lifted = card ? eye.up : up
  const towards = card ? 0 : 1
  const w = eye.wide * margin
  const h = eye.high * margin
  let least = Infinity
  for (let one = 0; one < directions; one++) {
    const turn = (one / directions) * Math.PI * 2
    const c = Math.cos(turn)
    const n = Math.sin(turn)
    // The way out along the strip and across it, as the eye sees it
    const dx = along.x * c + across.x * n
    const dy = along.y * c + across.y * n
    const dz = along.z * c + across.z * n
    const dRight = dx * eye.right.x + dy * eye.right.y + dz * eye.right.z
    const dUp = dx * eye.up.x + dy * eye.up.y + dz * eye.up.z
    const dAhead = dx * eye.ahead.x + dy * eye.ahead.y + dz * eye.ahead.z
    for (let corner = 0; corner < 8; corner++) {
      const bx = (corner & 1 ? box.max.x : box.min.x) * scale
      const by = (corner & 2 ? box.max.y : box.min.y) * scale
      const bz = (corner & 4 ? box.max.z : box.min.z) * scale * towards
      // The corner of a unit standing at the place, from the eye
      const px = origin.x + right.x * bx + lifted.x * by - along.x * bz - eye.at.x
      const py = origin.y + right.y * bx + lifted.y * by - along.y * bz - eye.at.y
      const pz = origin.z + right.z * bx + lifted.z * by - along.z * bz - eye.at.z
      const pRight = px * eye.right.x + py * eye.right.y + pz * eye.right.z
      const pUp = px * eye.up.x + py * eye.up.y + pz * eye.up.z
      const pAhead = px * eye.ahead.x + py * eye.ahead.y + pz * eye.ahead.z
      least = Math.min(least, bound(pRight, dRight, pAhead, dAhead, w), bound(-pRight, -dRight, pAhead, dAhead, w), bound(pUp, dUp, pAhead, dAhead, h), bound(-pUp, -dUp, pAhead, dAhead, h))
    }
  }
  return least
}
