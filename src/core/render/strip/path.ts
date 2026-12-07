// A bent strip is drawn along a centreline: the line its middle runs along in the world, sampled at stations a
// fixed length of strip apart, each with the strip's own frame there. A place between two stations is mixed from
// the two, on the CPU here and in a shader from the same numbers, so that what the rig places and what the
// vertex stage places stand on one line. This file imports no package, so its arithmetic is tested: a kind of
// strip hands the stations to a shader itself

// Any three numbers, as a vector of three's is
export interface Triple {
  x: number
  y: number
  z: number
}

// The strip's frame at a place on it, as strip/shape.ts has it: where the place is, and three directions of
// length one, each square to the other two
export interface Frame {
  readonly origin: Triple
  readonly across: Triple
  readonly up: Triple
  readonly along: Triple
}

// How the centreline runs at a place along it, in radians: its heading, to the right of the way it began where
// it is above 0; how steeply it climbs; and how far it leans about its own line, its right edge down where that
// is above 0
export interface Course {
  yaw: number
  pitch: number
  roll: number
}

export interface Path {
  // The length of strip between two stations, how many stations there are, and the length they span
  readonly step: number
  readonly count: number
  readonly length: number
  // Three numbers a station each: where it is, and which way across the strip and up off it are there. The way
  // along is square to those two, so it is worked out and not kept
  readonly origins: Float32Array
  readonly acrosses: Float32Array
  readonly ups: Float32Array
}

// Samples a centreline of at least this length, a station every step, from what the course says of each place
// along it. It begins at the world's origin and heads down the world's -z, as the flat strip does. Each station
// is set a step on from the last, along the line's own heading half-way between the two, so the stations stand
// exactly a step apart and length along the centreline is length along the strip
export function trace(length: number, step: number, course: (s: number, out: Course) => void): Path {
  const count = Math.max(2, Math.ceil(length / step) + 1)
  const origins = new Float32Array(count * 3)
  const acrosses = new Float32Array(count * 3)
  const ups = new Float32Array(count * 3)
  const at: Course = { yaw: 0, pitch: 0, roll: 0 }
  let x = 0
  let y = 0
  let z = 0
  for (let station = 0; station < count; station++) {
    const s = station * step
    course(s, at)
    const cosYaw = Math.cos(at.yaw)
    const sinYaw = Math.sin(at.yaw)
    const cosPitch = Math.cos(at.pitch)
    const sinPitch = Math.sin(at.pitch)
    const cosRoll = Math.cos(at.roll)
    const sinRoll = Math.sin(at.roll)
    // Level across the heading, and square to both that and the heading: the frame before it leans
    const upX = -sinYaw * sinPitch
    const upY = cosPitch
    const upZ = cosYaw * sinPitch
    const to = station * 3
    origins[to] = x
    origins[to + 1] = y
    origins[to + 2] = z
    acrosses[to] = cosYaw * cosRoll - upX * sinRoll
    acrosses[to + 1] = -upY * sinRoll
    acrosses[to + 2] = sinYaw * cosRoll - upZ * sinRoll
    ups[to] = upX * cosRoll + cosYaw * sinRoll
    ups[to + 1] = upY * cosRoll
    ups[to + 2] = upZ * cosRoll + sinYaw * sinRoll

    course(s + step / 2, at)
    const run = Math.cos(at.pitch) * step
    x += Math.sin(at.yaw) * run
    y += Math.sin(at.pitch) * step
    z -= Math.cos(at.yaw) * run
  }
  return { step, count, length: (count - 1) * step, origins, acrosses, ups }
}

// The frame worked out last: where the line is, then which way across, up and along are there, three numbers
// each, kept so that finding a place makes nothing and writes only what it hands back
const mix = new Float64Array(12)

// The frame at a place along the centreline, mixed from the two stations it lies between: where the line is,
// and the three directions. Past either end the line runs straight on. A shader that maps the same strip does
// these same sums, in this order. A direction's length is the root of its squares, written out: Math.hypot hands
// back a number made anew on the heap at every call, and a place is found many times a frame
function mixed(path: Path, s: number): void {
  const within = Math.min(Math.max(s, 0), path.length)
  const steps = within / path.step
  const station = Math.min(Math.floor(steps), path.count - 2)
  const share = steps - station
  const a = station * 3
  const b = a + 3
  const { origins, acrosses, ups } = path

  let acrossX = acrosses[a] + (acrosses[b] - acrosses[a]) * share
  let acrossY = acrosses[a + 1] + (acrosses[b + 1] - acrosses[a + 1]) * share
  let acrossZ = acrosses[a + 2] + (acrosses[b + 2] - acrosses[a + 2]) * share
  const acrossLength = Math.sqrt(acrossX * acrossX + acrossY * acrossY + acrossZ * acrossZ)
  acrossX /= acrossLength
  acrossY /= acrossLength
  acrossZ /= acrossLength

  // What is left of up once what lies across is taken from it, so the two stay square
  let upX = ups[a] + (ups[b] - ups[a]) * share
  let upY = ups[a + 1] + (ups[b + 1] - ups[a + 1]) * share
  let upZ = ups[a + 2] + (ups[b + 2] - ups[a + 2]) * share
  const lies = upX * acrossX + upY * acrossY + upZ * acrossZ
  upX -= acrossX * lies
  upY -= acrossY * lies
  upZ -= acrossZ * lies
  const upLength = Math.sqrt(upX * upX + upY * upY + upZ * upZ)
  upX /= upLength
  upY /= upLength
  upZ /= upLength

  const alongX = upY * acrossZ - upZ * acrossY
  const alongY = upZ * acrossX - upX * acrossZ
  const alongZ = upX * acrossY - upY * acrossX
  const past = s - within

  mix[0] = origins[a] + (origins[b] - origins[a]) * share + alongX * past
  mix[1] = origins[a + 1] + (origins[b + 1] - origins[a + 1]) * share + alongY * past
  mix[2] = origins[a + 2] + (origins[b + 2] - origins[a + 2]) * share + alongZ * past
  mix[3] = acrossX
  mix[4] = acrossY
  mix[5] = acrossZ
  mix[6] = upX
  mix[7] = upY
  mix[8] = upZ
  mix[9] = alongX
  mix[10] = alongY
  mix[11] = alongZ
}

// The strip's frame at a place on it: s along it and x across it. Writes out and gives it back
export function frame<F extends Frame>(path: Path, s: number, x: number, out: F): F {
  mixed(path, s)
  out.origin.x = mix[0] + mix[3] * x
  out.origin.y = mix[1] + mix[4] * x
  out.origin.z = mix[2] + mix[5] * x
  out.across.x = mix[3]
  out.across.y = mix[4]
  out.across.z = mix[5]
  out.up.x = mix[6]
  out.up.y = mix[7]
  out.up.z = mix[8]
  out.along.x = mix[9]
  out.along.y = mix[10]
  out.along.z = mix[11]
  return out
}

// Where a place on the strip is in the world: s along it, x across it, and a height off its surface. Writes out
// and gives it back
export function place<T extends Triple>(path: Path, s: number, x: number, height: number, out: T): T {
  mixed(path, s)
  out.x = mix[0] + mix[3] * x + mix[6] * height
  out.y = mix[1] + mix[4] * x + mix[7] * height
  out.z = mix[2] + mix[5] * x + mix[8] * height
  return out
}
