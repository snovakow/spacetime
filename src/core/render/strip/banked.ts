import { clamp, cross, dot, floor, int, ivec2, min, mix, normalize, textureLoad } from 'three/tsl'
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { frame, place, trace } from './path.ts'
import type { Course } from './path.ts'
import type { StripFrameNodes, StripKind, StripShape } from './shape.ts'

// The banked strip: a road that bends, climbs and leans into its bends, as a valley's does. A look says where
// each bend stands and how far it turns, the strip is laid along the centreline those bends make, and it leans
// by how sharply it is turning. The rules still hold it flat

// One bend. It starts at a place along the strip and runs this long, and over that length the strip turns this
// far in all, in radians, to the right where that is above 0, and climbs this much in all. It eases into its
// turn and out again, so that the strip never kinks, and two bends may lie over one another
export interface Bend {
  readonly at: number
  readonly length: number
  readonly turn?: number
  readonly rise?: number
}

// What a look gives beside the kind's id. A strip with no bend is the flat one
export interface Banked {
  readonly bends?: readonly Bend[]
  // How far the strip leans into a bend: its lean is the angle whose tangent is this length times how sharply it
  // turns, in radians to each of its units. 8 where left out, and 0 for a strip that bends and never leans
  readonly lean?: number
}

// The length of strip between two stations of the centreline, and the most stations a strip is given, past
// which they stand further apart: a station is one column of the texture a shader reads
const step = 1
const most = 2048
const lean = 8
// How far past the strip's far end the centreline is sampled, so that what a look lays beyond the end still bends
const beyond = 40
// The steepest the strip climbs, as the sine of its slope
const steepest = 0.9
const turn = Math.PI * 2

// How far through its turn a bend is at a place along it, 0 to 1, and how fast it is turning there against its
// own mean: nothing at its two ends and twice the mean half-way
const through = (share: number): number => (share <= 0 ? 0 : share >= 1 ? 1 : share - Math.sin(turn * share) / turn)
const rate = (share: number): number => (share <= 0 || share >= 1 ? 0 : 1 - Math.cos(turn * share))

// The mapping along a sampled centreline, on the CPU from the path and in a shader from a texture of the same
// stations, a column each: where it is, which way is across and which way is up. A shader reads the two
// stations a place lies between as they are and mixes them itself, as the path does, since a texture of floats
// is not everywhere one the GPU will mix
function shapeOf(spec: Banked, length: number): StripShape {
  const bends = spec.bends ?? []
  const leans = spec.lean ?? lean
  const course = (s: number, out: Course): void => {
    let yaw = 0
    let climb = 0
    let bending = 0
    for (let at = 0; at < bends.length; at++) {
      const bend = bends[at]
      const share = (s - bend.at) / bend.length
      const mean = 1 / bend.length
      yaw += (bend.turn ?? 0) * through(share)
      bending += (bend.turn ?? 0) * mean * rate(share)
      climb += (bend.rise ?? 0) * mean * rate(share)
    }
    out.yaw = yaw
    out.pitch = Math.asin(Math.min(steepest, Math.max(-steepest, climb)))
    out.roll = Math.atan(leans * bending)
  }
  const path = trace(length, Math.max(step, length / (most - 1)), course)

  const count = path.count
  const data = new Float32Array(count * 3 * 4)
  for (let station = 0; station < count; station++) {
    for (const [row, from] of [path.origins, path.acrosses, path.ups].entries()) {
      const to = (row * count + station) * 4
      data[to] = from[station * 3]
      data[to + 1] = from[station * 3 + 1]
      data[to + 2] = from[station * 3 + 2]
    }
  }
  const stations = new DataTexture(data, count, 3, RGBAFormat, FloatType)
  stations.minFilter = stations.magFilter = NearestFilter
  stations.generateMipmaps = false
  stations.needsUpdate = true

  // The frame at a place along the centreline, the same sums in the same order as the path's own
  const nodesAt = (s: Node<'float'>): StripFrameNodes => {
    const within = clamp(s, 0, path.length)
    const along = within.div(path.step)
    const station = min(floor(along), count - 2)
    const share = along.sub(station)
    const first = int(station)
    const read = (row: number, next: number): Node<'vec3'> => textureLoad(stations, ivec2(first.add(next), row)).xyz
    const across = normalize(mix(read(1, 0), read(1, 1), share))
    const lifted = mix(read(2, 0), read(2, 1), share)
    const up = normalize(lifted.sub(across.mul(dot(lifted, across))))
    const ahead = cross(up, across)
    return { origin: mix(read(0, 0), read(0, 1), share).add(ahead.mul(s.sub(within))), across, up, along: ahead }
  }

  return {
    place: (s, x, height, out) => place(path, s, x, height, out),
    frame: (s, x, out) => frame(path, s, x, out),
    placeNode(s, x, height) {
      const at = nodesAt(s)
      return at.origin.add(at.across.mul(x)).add(at.up.mul(height))
    },
    frameNode(s, x) {
      const at = nodesAt(s)
      return { origin: at.origin.add(at.across.mul(x)), across: at.across, up: at.up, along: at.along }
    },
    dispose() {
      stations.dispose()
    },
  }
}

export const banked: StripKind<Banked> = {
  built: true,
  tuning: {},
  shape: (spec, strip) => shapeOf(spec, strip.length + beyond),
}
