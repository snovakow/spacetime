import assert from 'node:assert/strict'
import test from 'node:test'
import { eyeOf, margin, meet, reach } from './middle.ts'
import type { Eye } from './middle.ts'
import { frame, trace } from './strip/path.ts'
import type { Course, Frame, Triple } from './strip/path.ts'

// The table of where the tableau stands, with nothing drawn. The eye is posed as the rig poses it while no level
// is in play, from the rig's own numbers: behind the strip's start by 11.3 at 45 degrees up, looking 24 degrees
// down, its angle of view 50 degrees up a picture wider than tall, and on a taller one widened to at most 65 degrees
// and drawn back until the strip, 8 wide with 0.6 kept clear beside it, fits across. Each reading is a predicate,
// and where a fault is planted beside one, such as the placing as it stood before or half-mended, the reading is
// shown to fail for it

const degrees = Math.PI / 180
const triple = (x = 0, y = 0, z = 0): Triple => ({ x, y, z })
const blank = (): Frame => ({ origin: triple(), across: triple(), up: triple(), along: triple() })
const dot = (a: Triple, b: Triple): number => a.x * b.x + a.y * b.y + a.z * b.z

// The flat strip, as strip/flat.ts lays it: x across is the world's x, up its y, and s runs down the world's -z
const flat = {
  frame(s: number, x: number, out: Frame): Frame {
    Object.assign(out.origin, { x, y: 0, z: -s })
    Object.assign(out.across, { x: 1, y: 0, z: 0 })
    Object.assign(out.up, { x: 0, y: 1, z: 0 })
    Object.assign(out.along, { x: 0, y: 0, z: -1 })
    return out
  },
}

// A strip that bends from its start: it turns, climbs and leans as it goes, sampled as a banked strip is
const bending = (s: number, out: Course): void => {
  out.yaw = 0.012 * s
  out.pitch = 0.15 * Math.sin(s / 20)
  out.roll = 0.1 * Math.sin(s / 15)
}
const path = trace(80, 1, bending)
const bent = { frame: (s: number, x: number, out: Frame): Frame => frame(path, s, x, out) }

// The eye as the rig poses it at the strip's start, on a picture this wide against its height, and where on the
// strip the bottom of the picture falls
function posed(aspect: number): { eye: Eye; foot: number; distance: number } {
  const landscape = Math.tan(25 * degrees)
  const half = aspect >= 1 ? landscape : Math.min(Math.tan(32.5 * degrees), landscape / aspect)
  const fit = Math.max(1, (8 / 2 + 0.6) / (11.3 * half * aspect))
  const distance = 11.3 * fit
  const back = distance * Math.cos(45 * degrees)
  const height = distance * Math.sin(45 * degrees)
  const down = 24 * degrees
  const eye: Eye = {
    at: triple(0, height, back),
    right: triple(1, 0, 0),
    up: triple(0, Math.cos(down), -Math.sin(down)),
    ahead: triple(0, -Math.sin(down), -Math.cos(down)),
    wide: half * aspect,
    high: half,
  }
  return { eye, foot: -back + height / Math.tan(down + Math.atan(half)), distance }
}
const wide = posed(900 / 600)
const tall = posed(390 / 844)

// How far a point stands off the eye's middle line of sight, and where it falls in the picture, as shares of the
// way from the middle to the edge across and up
function offLine(eye: Eye, point: Triple): number {
  const v = triple(point.x - eye.at.x, point.y - eye.at.y, point.z - eye.at.z)
  const along = dot(v, eye.ahead)
  return Math.hypot(v.x - eye.ahead.x * along, v.y - eye.ahead.y * along, v.z - eye.ahead.z * along)
}
function inPicture(eye: Eye, point: Triple): [number, number] {
  const v = triple(point.x - eye.at.x, point.y - eye.at.y, point.z - eye.at.z)
  const ahead = dot(v, eye.ahead)
  return [dot(v, eye.right) / (ahead * eye.wide), dot(v, eye.up) / (ahead * eye.high)]
}

// A place on a strip lifted off it, in the world
function lifted(strip: { frame(s: number, x: number, out: Frame): Frame }, s: number, x: number, height: number): Triple {
  const at = strip.frame(s, x, blank())
  return triple(at.origin.x + at.up.x * height, at.origin.y + at.up.y * height, at.origin.z + at.up.z * height)
}

// The plain unit: its foot on the strip, 0.62 tall and 0.32 across, so its middle stands 0.31 off the strip
const middle = 0.31
const box = { min: triple(-0.16, 0, -0.16), max: triple(0.16, 0.62, 0.16) }

await test("the eye is read from a camera's matrices", () => {
  // A camera at (1, 2, 3), turned a quarter about up so that it looks down the world's -x, with a 50 degree view on
  // a picture 1.5 times as wide as tall
  const world = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 2, 3, 1]
  const f = 1 / Math.tan(25 * degrees)
  const projection = [f / 1.5, 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -1, 0]
  const eye = eyeOf(world, projection, { at: triple(), right: triple(), up: triple(), ahead: triple(), wide: 0, high: 0 })
  assert.deepEqual([eye.at, eye.right, eye.up, eye.ahead], [triple(1, 2, 3), triple(0, 0, -1), triple(0, 1, 0), triple(-1, -0, -0)])
  assert.ok(Math.abs(eye.wide - Math.tan(25 * degrees) * 1.5) < 1e-12 && Math.abs(eye.high - Math.tan(25 * degrees)) < 1e-12)
})

await test('the middle line of sight meets a flat strip 9.96 ahead of its start on a wide picture, whose foot lies 1.04 behind it and 11.0 short of the point', () => {
  const out = new Float64Array(3)
  assert.equal(meet(flat, wide.eye, 0, false, blank(), out), true)
  assert.ok(Math.abs(out[0] - 9.96) < 0.005, `s ${out[0]}`)
  assert.ok(Math.abs(out[1]) < 1e-9, `x ${out[1]}`)
  assert.ok(Math.abs(wide.foot + 1.04) < 0.005, `foot ${wide.foot}`)
  assert.ok(Math.abs(out[0] - wide.foot - 11.0) < 0.005, `short ${out[0] - wide.foot}`)
  // Where the line meets the plane of the strip, worked out at once: the rig's height over the tangent of its pitch
  const straight = -wide.eye.at.z + wide.eye.at.y / Math.tan(24 * degrees)
  assert.ok(Math.abs(out[0] - straight) < 1e-9)
  // Planted: the strip's start, where the tableau stood about, is not on the line
  assert.ok(offLine(wide.eye, lifted(flat, 0, 0, 0)) > 1)
})

await test('on a picture taller than wide the rig stands further off, and the line meets the strip further ahead', () => {
  const out = new Float64Array(3)
  assert.equal(meet(flat, tall.eye, 0, false, blank(), out), true)
  const straight = -tall.eye.at.z + tall.eye.at.y / Math.tan(24 * degrees)
  assert.ok(tall.distance > 11.3 + 1)
  assert.ok(Math.abs(out[0] - straight) < 1e-9 && out[0] > 9.96 + 1, `s ${out[0]}`)
  assert.ok(offLine(tall.eye, lifted(flat, out[0], out[1], 0)) < 1e-9)
})

await test('on a strip that bends, climbs and leans from its start, the point found lies on the line', () => {
  for (const { eye } of [wide, tall]) {
    const out = new Float64Array(3)
    assert.equal(meet(bent, eye, 0, false, blank(), out), true)
    assert.ok(offLine(eye, lifted(bent, out[0], out[1], 0)) < 1e-7)
    // Planted: the point the flat strip would give is off this one's line
    const flatOut = new Float64Array(3)
    meet(flat, eye, 0, false, blank(), flatOut)
    assert.ok(offLine(eye, lifted(bent, flatOut[0], flatOut[1], 0)) > 0.01)
  }
})

await test("the one unit's middle lies on the line at a pull back of 0, 1 and 4 powers, its foot on the strip", () => {
  for (const strip of [flat, bent]) {
    for (const { eye } of [wide, tall]) {
      for (const powers of [0, 1, 4]) {
        const scale = 10 ** -powers
        const out = new Float64Array(3)
        assert.equal(meet(strip, eye, middle * scale, false, blank(), out), true)
        assert.ok(offLine(eye, lifted(strip, out[0], out[1], middle * scale)) < 1e-7, `${powers} powers`)
        // Planted: with its foot on the line in place of its middle, the middle stands off it
        const footed = new Float64Array(3)
        meet(strip, eye, 0, false, blank(), footed)
        assert.ok(offLine(eye, lifted(strip, footed[0], footed[1], middle * scale)) > 1e-3 * scale)
      }
    }
  }
})

await test("a card's middle, lifted along the eye's up, lies on the line", () => {
  const out = new Float64Array(3)
  const at = blank()
  assert.equal(meet(flat, wide.eye, 0.5, true, at, out), true)
  const o = flat.frame(out[0], out[1], blank()).origin
  assert.ok(offLine(wide.eye, triple(o.x + wide.eye.up.x * 0.5, o.y + wide.eye.up.y * 0.5, o.z + wide.eye.up.z * 0.5)) < 1e-9)
})

await test('a row stands about the point: its step from the point shrinks with the picture by the same power of ten', () => {
  for (const { eye } of [wide, tall]) {
    const point = new Float64Array(3)
    meet(flat, eye, 0, false, blank(), point)
    const centre = lifted(flat, point[0], point[1], 0)
    const steps: Triple[] = []
    for (const powers of [0, 1, 4]) {
      const scale = 10 ** -powers
      const foot = new Float64Array(3)
      meet(flat, eye, middle * scale, false, blank(), foot)
      // A row 1.5 along the strip and 0.8 across from the middle unit, at the picture's size
      const row = lifted(flat, foot[0] + 1.5 * scale, foot[1] - 0.8 * scale, 0)
      steps.push(triple((row.x - centre.x) / scale, (row.y - centre.y) / scale, (row.z - centre.z) / scale))
    }
    for (const step of steps) assert.ok(Math.hypot(step.x - steps[0].x, step.y - steps[0].y, step.z - steps[0].z) < 1e-9)
    // Planted: about the strip's start, as the tableau was scaled, the row's step from the point does not shrink so
    const start = [0, 1, 4].map((powers) => {
      const scale = 10 ** -powers
      const row = lifted(flat, (0.42 + 1.5) * scale, -0.8 * scale, 0)
      return triple((row.x - centre.x) / scale, (row.y - centre.y) / scale, (row.z - centre.z) / scale)
    })
    assert.ok(Math.hypot(start[2].x - start[0].x, start[2].y - start[0].y, start[2].z - start[0].z) > 1)
  }
})

await test('a mass reaches no further than keeps every unit of its rim in the picture by the margin, and no less', () => {
  for (const { eye } of [wide, tall]) {
    for (const scale of [1, 0.1]) {
      const out = new Float64Array(3)
      meet(flat, eye, middle * scale, false, blank(), out)
      const at = flat.frame(out[0], out[1], blank())
      const most = reach(eye, at, box, scale, false, 32)
      assert.ok(most > 0 && Number.isFinite(most))
      // Every corner of a unit on the rim, in a finer round of directions than the reach was read in, and the most
      // any of them stands from the middle as a share of the way to the edge
      const furthest = (rim: number): number => {
        let worst = 0
        for (let one = 0; one < 360; one++) {
          const turn = (one / 360) * Math.PI * 2
          for (let corner = 0; corner < 8; corner++) {
            const x = (corner & 1 ? box.max.x : box.min.x) * scale
            const y = (corner & 2 ? box.max.y : box.min.y) * scale
            const z = (corner & 4 ? box.max.z : box.min.z) * scale
            const s = out[0] + rim * Math.cos(turn) - z
            const across = out[1] + rim * Math.sin(turn) + x
            const [h, v] = inPicture(eye, lifted(flat, s, across, y))
            worst = Math.max(worst, Math.abs(h), Math.abs(v))
          }
        }
        return worst
      }
      assert.ok(furthest(most) <= margin + 0.002, `at the reach ${furthest(most)}`)
      // Planted: a rim a twentieth further leaves the margin
      assert.ok(furthest(most * 1.05) > margin, `past the reach ${furthest(most * 1.05)}`)
    }
  }
})

await test('a line that looks up, or along the strip, meets nothing', () => {
  const up: Eye = { ...wide.eye, ahead: triple(0, 0.3, -0.95) }
  const along: Eye = { ...wide.eye, ahead: triple(0, 0, -1) }
  for (const eye of [up, along]) {
    const out = new Float64Array([7, 7, 7])
    assert.equal(meet(flat, eye, 0, false, blank(), out), false)
    assert.deepEqual([...out], [7, 7, 7])
  }
})
