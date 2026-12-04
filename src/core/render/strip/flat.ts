import { vec3 } from 'three/tsl'
import type { StripFrame, StripKind, StripShape } from './shape.ts'

// The strip as the rules hold it, laid straight on the ground: x across it is the world's x, a height off it the
// world's y, and s along it runs away down the world's -z, so that the far end is ahead of a camera that looks
// the way three's cameras do

const across = vec3(1, 0, 0)
const up = vec3(0, 1, 0)
const along = vec3(0, 0, -1)

// One shape serves every flat strip, since it holds nothing of the strip it is asked for
const shape: StripShape = {
  place: (s, x, height, out) => out.set(x, height, -s),
  frame(s, x, out: StripFrame) {
    out.origin.set(x, 0, -s)
    out.across.set(1, 0, 0)
    out.up.set(0, 1, 0)
    out.along.set(0, 0, -1)
    return out
  },
  placeNode: (s, x, height) => vec3(x, height, s.negate()),
  frameNode: (s, x) => ({ origin: vec3(x, 0, s.negate()), across, up, along }),
  dispose() {},
}

export const flat: StripKind = {
  built: true,
  tuning: {},
  shape: () => shape,
}
