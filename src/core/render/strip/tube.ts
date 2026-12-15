import { clamp, cos, cross, dot, floor, int, ivec2, min, mix, normalize, sin, textureLoad } from 'three/tsl'
import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { frame, trace } from './path.ts'
import type { Course, Frame, Path } from './path.ts'
import type { StripFrame, StripFrameNodes, StripKind, StripShape } from './shape.ts'

// The tube: the strip wrapped round the inside of a pipe, as the wall of a vessel is. Its middle line runs
// along the pipe's floor, a place across it stands that far round the wall, and a height off it is a length in
// towards the pipe's own middle. So the mass stands in a trough that climbs to either side of it, and what a
// look lays past the strip's edges closes the pipe overhead. The pipe may wind: a look says where each bend
// stands and how far it turns. The rules still hold the strip flat

// One bend of the pipe. It starts at a place along the strip and runs this long, and over that length the pipe
// turns this far in all, in radians, to the right where that is above 0, and climbs this much in all. It eases
// into its turn and out again, so that the pipe never kinks, and two bends may lie over one another
export interface Bend {
  readonly at: number
  readonly length: number
  readonly turn?: number
  readonly rise?: number
}

// What a look gives beside the kind's id
export interface Tube {
  // The pipe's radius, in the strip's units: from its floor to its own middle line. A strip as wide as half the
  // pipe's girth climbs to its walls' full height on either side, and a wider one would close over itself
  readonly radius: number
  readonly bends?: readonly Bend[]
}

// The length of strip between two stations of the centreline, and the most stations a strip is given, past
// which they stand further apart: a station is one column of the texture a shader reads
const step = 1
const most = 2048
// How far past the strip's far end the centreline is sampled, so that what a look lays beyond the end still bends
const beyond = 40
// The steepest the pipe climbs, as the sine of its slope
const steepest = 0.9
const turn = Math.PI * 2

// How far through its turn a bend is at a place along it, 0 to 1, and how fast it is turning there against its
// own mean: nothing at its two ends and twice the mean half-way
const through = (share: number): number => (share <= 0 ? 0 : share >= 1 ? 1 : share - Math.sin(turn * share) / turn)
const rate = (share: number): number => (share <= 0 || share >= 1 ? 0 : 1 - Math.cos(turn * share))

// The mapping round a pipe whose floor runs along a sampled centreline. Along the strip it is the centreline's
// own, mixed from two stations as strip/path.ts mixes them, on the CPU from the path and in a shader from a
// texture of the same stations by the same sums in the same order; a shader reads the two stations as they are
// and mixes them itself, since a texture of floats is not everywhere one the GPU will mix. Across the strip it
// is a turn about the pipe's middle line, by the angle the place's distance round the wall subtends
function shapeOf(spec: Tube, length: number): StripShape {
  const radius = spec.radius
  const bends = spec.bends ?? []
  const course = (s: number, out: Course): void => {
    let yaw = 0
    let climb = 0
    for (let at = 0; at < bends.length; at++) {
      const bend = bends[at]
      const share = (s - bend.at) / bend.length
      yaw += (bend.turn ?? 0) * through(share)
      climb += ((bend.rise ?? 0) / bend.length) * rate(share)
    }
    out.yaw = yaw
    out.pitch = Math.asin(Math.min(steepest, Math.max(-steepest, climb)))
    // A pipe is round, so it has no lean of its own to show
    out.roll = 0
  }
  const path: Path = trace(length, Math.max(step, length / (most - 1)), course)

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

  // The floor's frame at a place along the centreline, kept so that finding a place makes nothing
  const floorAt: Frame = { origin: { x: 0, y: 0, z: 0 }, across: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 0, z: 0 }, along: { x: 0, y: 0, z: 0 } }

  // The floor's frame at a place along the centreline in a shader, the same sums in the same order as the path's
  const floorNodes = (s: Node<'float'>): StripFrameNodes => {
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

  // The frame on the wall at a place across the strip, from the floor's: turned about the pipe's middle line,
  // which stands a radius above the floor, so that up is the way in to that line
  const wallNodes = (s: Node<'float'>, x: Node<'float'>): StripFrameNodes => {
    const at = floorNodes(s)
    const angle = x.div(radius)
    const c = cos(angle)
    const n = sin(angle)
    const across = at.across.mul(c).add(at.up.mul(n))
    const up = at.up.mul(c).sub(at.across.mul(n))
    return { origin: at.origin.add(at.up.mul(radius)).sub(up.mul(radius)), across, up, along: at.along }
  }

  return {
    place(s, x, height, out) {
      frame(path, s, 0, floorAt)
      const angle = x / radius
      const c = Math.cos(angle)
      const n = Math.sin(angle)
      const { origin, across, up } = floorAt
      // In from the wall by the height, along the wall's own up, from the place on the wall
      const reach = height - radius
      return out.set(
        origin.x + up.x * radius + (up.x * c - across.x * n) * reach,
        origin.y + up.y * radius + (up.y * c - across.y * n) * reach,
        origin.z + up.z * radius + (up.z * c - across.z * n) * reach,
      )
    },
    frame(s, x, out: StripFrame) {
      frame(path, s, 0, floorAt)
      const angle = x / radius
      const c = Math.cos(angle)
      const n = Math.sin(angle)
      const { origin, across, up, along } = floorAt
      out.across.set(across.x * c + up.x * n, across.y * c + up.y * n, across.z * c + up.z * n)
      out.up.set(up.x * c - across.x * n, up.y * c - across.y * n, up.z * c - across.z * n)
      out.along.set(along.x, along.y, along.z)
      out.origin.set(origin.x + (up.x - out.up.x) * radius, origin.y + (up.y - out.up.y) * radius, origin.z + (up.z - out.up.z) * radius)
      return out
    },
    placeNode(s, x, height) {
      const at = wallNodes(s, x)
      return at.origin.add(at.up.mul(height))
    },
    frameNode: wallNodes,
    dispose() {
      stations.dispose()
    },
  }
}

export const tube: StripKind<Tube> = {
  built: true,
  tuning: {},
  shape: (spec, strip) => shapeOf(spec, strip.length + beyond),
}
