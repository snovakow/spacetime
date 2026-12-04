import assert from 'node:assert/strict'
import test from 'node:test'
import type { Strip } from './strip.ts'
import { holds, laneAt, stripFaults } from './strip.ts'

const strip: Strip = {
  length: 100,
  width: 8,
  walls: [
    { s: [20, 60], x: -1 },
    { s: [20, 60], x: 2, open: { from: 0, to: 5 } },
    { s: [70, 90], x: 0 },
  ],
}

await test('the strip holds what stands wholly on it', () => {
  assert.equal(holds(strip, 0, 0), true)
  assert.equal(holds(strip, 100, -4), true)
  assert.equal(holds(strip, 100.1, 0), false)
  assert.equal(holds(strip, -0.1, 0), false)
  assert.equal(holds(strip, 50, 3, 2), true)
  assert.equal(holds(strip, 50, 3, 2.1), false)
  assert.equal(holds(strip, Number.NaN, 0), false)
})

await test('a lane runs between the nearest shut walls beside a place, or to the edges', () => {
  const lane = { left: 0, right: 0 }
  const shut = [{ open: false }, { open: false }, { open: false }]
  laneAt(strip, shut, 10, 0, lane)
  assert.deepEqual(lane, { left: -4, right: 4 })
  laneAt(strip, shut, 40, 0, lane)
  assert.deepEqual(lane, { left: -1, right: 2 })
  laneAt(strip, shut, 40, -3, lane)
  assert.deepEqual(lane, { left: -4, right: -1 })
  laneAt(strip, shut, 40, 3, lane)
  assert.deepEqual(lane, { left: 2, right: 4 })
  laneAt(strip, shut, 80, 1, lane)
  assert.deepEqual(lane, { left: 0, right: 4 })
})

await test('an open wall parts no lane', () => {
  const lane = { left: 0, right: 0 }
  laneAt(strip, [{ open: false }, { open: true }, { open: false }], 40, 0, lane)
  assert.deepEqual(lane, { left: -1, right: 4 })
  laneAt(strip, [{ open: true }, { open: true }, { open: true }], 40, 0, lane)
  assert.deepEqual(lane, { left: -4, right: 4 })
})

await test("a strip's faults are said in words", () => {
  assert.deepEqual(stripFaults(strip), [])
  assert.deepEqual(stripFaults({ length: 0, width: 8, walls: [] }), ["The strip's length, 0, is not above 0."])
  assert.deepEqual(stripFaults({ length: 100, width: -8, walls: [] }), ["The strip's width, -8, is not above 0."])
  assert.deepEqual(stripFaults({ ...strip, walls: [{ s: [60, 20], x: 0 }] }), ['Wall 0 ends at 20, no further along than it starts.'])
  assert.deepEqual(stripFaults({ ...strip, walls: [{ s: [20, 60], x: 5 }] }), ['Wall 0 runs off the strip.'])
  assert.deepEqual(stripFaults({ ...strip, walls: [{ s: [20, 60], x: 0, open: { from: 3, to: 1 } }] }), ['Wall 0 has a window that shuts at 1, no later than it opens.'])
})
