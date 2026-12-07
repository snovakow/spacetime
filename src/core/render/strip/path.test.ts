import assert from 'node:assert/strict'
import test from 'node:test'
import { frame, place, trace } from './path.ts'
import type { Course, Frame, Path, Triple } from './path.ts'

const triple = (): Triple => ({ x: 0, y: 0, z: 0 })
const emptyFrame = (): Frame => ({ origin: triple(), across: triple(), up: triple(), along: triple() })
const dot = (a: Triple, b: Triple): number => a.x * b.x + a.y * b.y + a.z * b.z
const off = (a: Triple, b: Triple): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

// A centreline that turns, climbs and leans all at once: a quarter turn to the right over its first half and
// back over its second, over a rise, leaning into each bend
const length = 240
const winding = (s: number, out: Course): void => {
  const along = Math.min(Math.max(s / length, 0), 1)
  out.yaw = (Math.PI / 2) * Math.sin(Math.PI * along) ** 2
  out.pitch = 0.2 * Math.sin(2 * Math.PI * along)
  out.roll = 0.3 * Math.sin(2 * Math.PI * along)
}
const straight = (_s: number, out: Course): void => {
  out.yaw = out.pitch = out.roll = 0
}

// The frame of one station, as the path keeps it
function station(path: Path, at: number): { origin: Triple; across: Triple; up: Triple } {
  const read = (from: Float32Array): Triple => ({ x: from[at * 3], y: from[at * 3 + 1], z: from[at * 3 + 2] })
  return { origin: read(path.origins), across: read(path.acrosses), up: read(path.ups) }
}

await test('a path has a station at each step, from the origin, and spans the length asked for', () => {
  const path = trace(length, 2, winding)
  assert.equal(path.step, 2)
  assert.equal(path.count, 121)
  assert.equal(path.length, 240)
  assert.deepEqual(station(path, 0).origin, { x: 0, y: 0, z: 0 })
  // A length that is no whole number of steps is spanned by one station more
  assert.equal(trace(9, 2, straight).count, 6)
  assert.equal(trace(9, 2, straight).length, 10)
})

await test('the sampled frames are orthonormal', () => {
  const path = trace(length, 2, winding)
  for (let at = 0; at < path.count; at++) {
    const { across, up } = station(path, at)
    assert.ok(Math.abs(Math.hypot(across.x, across.y, across.z) - 1) < 1e-6, `across at station ${at}`)
    assert.ok(Math.abs(Math.hypot(up.x, up.y, up.z) - 1) < 1e-6, `up at station ${at}`)
    assert.ok(Math.abs(dot(across, up)) < 1e-6, `across and up at station ${at}`)
  }
})

await test('a frame between two stations is orthonormal, and its way along is up crossed with across', () => {
  const path = trace(length, 2, winding)
  const out = emptyFrame()
  for (let s = -7.3; s < length + 9; s += 0.37) {
    frame(path, s, 0, out)
    for (const [name, one] of [['across', out.across], ['up', out.up], ['along', out.along]] as const) assert.ok(Math.abs(Math.hypot(one.x, one.y, one.z) - 1) < 1e-9, `${name} at ${s}`)
    assert.ok(Math.abs(dot(out.across, out.up)) < 1e-9, `across and up at ${s}`)
    assert.ok(Math.abs(dot(out.across, out.along)) < 1e-9, `across and along at ${s}`)
    assert.ok(Math.abs(dot(out.up, out.along)) < 1e-9, `up and along at ${s}`)
    const crossed = { x: out.up.y * out.across.z - out.up.z * out.across.y, y: out.up.z * out.across.x - out.up.x * out.across.z, z: out.up.x * out.across.y - out.up.y * out.across.x }
    assert.ok(off(crossed, out.along) < 1e-9, `the way along at ${s}`)
  }
})

await test('length along the centreline is kept', () => {
  const path = trace(length, 2, winding)
  // Two stations stand a step apart, whatever the line does between them
  let total = 0
  for (let at = 1; at < path.count; at++) {
    const gap = off(station(path, at).origin, station(path, at - 1).origin)
    assert.ok(Math.abs(gap - path.step) < 1e-4, `stations ${at - 1} and ${at} stand ${gap} apart`)
    total += gap
  }
  assert.ok(Math.abs(total - path.length) < 1e-2)

  // And a walk along the line in short strides covers the strip's own length, between any two places
  const here = triple()
  const last = triple()
  let walked = 0
  const from = 13.7
  const to = 201.3
  const strides = 4000
  place(path, from, 0, 0, last)
  for (let stride = 1; stride <= strides; stride++) {
    place(path, from + ((to - from) * stride) / strides, 0, 0, here)
    walked += off(here, last)
    last.x = here.x
    last.y = here.y
    last.z = here.z
  }
  assert.ok(Math.abs(walked - (to - from)) < 1e-3 * (to - from), `walked ${walked} over ${to - from}`)
})

await test('the line runs the way its frames say', () => {
  const path = trace(length, 1, winding)
  const out = emptyFrame()
  const ahead = triple()
  const behind = triple()
  for (let s = 3.25; s < length - 3; s += 5.5) {
    frame(path, s, 0, out)
    place(path, s + 0.5, 0, 0, ahead)
    place(path, s - 0.5, 0, 0, behind)
    const heading = { x: ahead.x - behind.x, y: ahead.y - behind.y, z: ahead.z - behind.z }
    const run = Math.hypot(heading.x, heading.y, heading.z)
    assert.ok(dot(heading, out.along) / run > 0.9995, `the heading at ${s}`)
  }
})

await test('place agrees with the frames', () => {
  const path = trace(length, 2, winding)
  const out = emptyFrame()
  const centre = emptyFrame()
  const placed = triple()
  for (const s of [-12, 0, 0.5, 31.4, 119.99, 120, 177.7, 240, 251]) {
    for (const [x, height] of [[0, 0], [3.5, 0], [-6, 1.25], [0.2, -4]]) {
      frame(path, s, x, out)
      frame(path, s, 0, centre)
      place(path, s, x, height, placed)
      // A place on the surface is its frame's origin, and one off the surface lies along the frame's up from it
      const expected = { x: out.origin.x + out.up.x * height, y: out.origin.y + out.up.y * height, z: out.origin.z + out.up.z * height }
      assert.ok(off(placed, expected) < 1e-9, `place at ${s}, ${x}, ${height}`)
      // A place across the strip lies along the centreline's across from the centreline, whose frame it shares
      const across = { x: centre.origin.x + centre.across.x * x, y: centre.origin.y + centre.across.y * x, z: centre.origin.z + centre.across.z * x }
      assert.ok(off(out.origin, across) < 1e-9, `the origin at ${s}, ${x}`)
      assert.deepEqual(out.across, centre.across)
      assert.deepEqual(out.up, centre.up)
      assert.deepEqual(out.along, centre.along)
    }
  }
})

await test('at a station the place is the station', () => {
  const path = trace(length, 2, winding)
  const out = emptyFrame()
  for (const at of [0, 1, 37, 60, 119, 120]) {
    frame(path, at * path.step, 0, out)
    const kept = station(path, at)
    assert.ok(off(out.origin, kept.origin) < 1e-9, `station ${at}`)
    assert.ok(off(out.across, kept.across) < 1e-6, `across at station ${at}`)
    assert.ok(off(out.up, kept.up) < 1e-6, `up at station ${at}`)
  }
})

await test('past either end the line runs straight on', () => {
  const path = trace(length, 2, winding)
  const end = emptyFrame()
  const placed = triple()
  for (const [edge, past] of [[0, -15], [path.length, 22.5]]) {
    frame(path, edge, 0, end)
    place(path, edge + past, 1.5, 0.5, placed)
    const expected = {
      x: end.origin.x + end.along.x * past + end.across.x * 1.5 + end.up.x * 0.5,
      y: end.origin.y + end.along.y * past + end.across.y * 1.5 + end.up.y * 0.5,
      z: end.origin.z + end.along.z * past + end.across.z * 1.5 + end.up.z * 0.5,
    }
    assert.ok(off(placed, expected) < 1e-9, `${past} past ${edge}`)
  }
})

await test('a course that never turns is the flat strip', () => {
  const path = trace(100, 2, straight)
  const placed = triple()
  for (const [s, x, height] of [[0, 0, 0], [12.5, -3, 0], [99, 4, 2], [130, 1, 1], [-8, 2, 0.5]]) {
    place(path, s, x, height, placed)
    assert.ok(off(placed, { x, y: height, z: -s }) < 1e-9, `place at ${s}, ${x}, ${height}`)
  }
})

await test('a place is found without the frame handed in being kept', () => {
  const path = trace(length, 2, winding)
  const first = place(path, 50, 1, 0, triple())
  const second = place(path, 150, -1, 2, triple())
  assert.notDeepEqual(first, second)
  // What is handed in is what comes back
  const out = triple()
  assert.equal(place(path, 50, 1, 0, out), out)
  assert.deepEqual(out, first)
  const held = emptyFrame()
  assert.equal(frame(path, 50, 1, held), held)
})
