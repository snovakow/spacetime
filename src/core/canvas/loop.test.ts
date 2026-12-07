import assert from 'node:assert/strict'
import { test } from 'node:test'
import { frameAt, frameTicks, frames, guide, phase, stepsTo, tileTick, ticks, turned, whole } from './loop.ts'
import { nearest } from './repeat.ts'

await test('a tile is drawn for an even tick, taken round its loop, and a second tile a tick behind the first', () => {
  assert.equal(ticks, 256)
  assert.equal(tileTick(0, 256), 0)
  assert.equal(tileTick(1, 256), 0)
  assert.equal(tileTick(2, 256), 2)
  assert.equal(tileTick(257, 256), 0)
  assert.equal(tileTick(258, 256), 2)
  assert.equal(tileTick(1000, 512), 488)
  assert.equal(tileTick(1, 256, 1), 0)
  assert.equal(tileTick(2, 256, 1), 0)
  assert.equal(tileTick(3, 256, 1), 2)
  assert.equal(tileTick(0, 256, 1), 254)
  // Over 120 ticks of the game each tile changes 60 times, the two never on one tick
  let first = 0
  let second = 0
  for (let tick = 1; tick <= 120; tick++) {
    const a = tileTick(tick, 256) !== tileTick(tick - 1, 256)
    const b = tileTick(tick, 256, 1) !== tileTick(tick - 1, 256, 1)
    if (a) first++
    if (b) second++
    assert.ok(!(a && b), `both change at tick ${tick}`)
  }
  assert.equal(first, 60)
  assert.equal(second, 60)
})

await test('the steps from one drawn tick to another are taken in order round the loop, a whole loop where none was drawn', () => {
  assert.equal(stepsTo(-1, 0, 256), 128)
  assert.equal(stepsTo(-1, 100, 512), 256)
  assert.equal(stepsTo(10, 10, 256), 0)
  assert.equal(stepsTo(10, 12, 256), 1)
  assert.equal(stepsTo(10, 16, 256), 3)
  assert.equal(stepsTo(254, 2, 256), 2)
  assert.equal(stepsTo(12, 10, 256), 127)
})

await test('a rate made whole turns a whole number of times a loop, so a tick and the tick a loop later draw one picture', () => {
  assert.equal(whole(0.78), 1)
  assert.equal(whole(-1.4), -1)
  assert.equal(whole(0.2), 0)
  assert.equal(whole(0.2, 1), 1)
  assert.equal(whole(-0.2, 1), -1)
  assert.equal(whole(2.6, 1), 3)
  for (const loop of [256, 512, 1024]) {
    for (const turns of [-3, -1, 0, 1, 2, 5]) {
      for (let tick = 0; tick < loop; tick += 37) {
        assert.ok(Math.abs(Math.sin(turned(tick, loop, turns, 0.3)) - Math.sin(turned(tick + loop, loop, turns, 0.3))) < 1e-9)
        assert.ok(Math.abs(Math.cos(turned(tick, loop, turns)) - Math.cos(turned(tick - 3 * loop, loop, turns))) < 1e-9)
      }
    }
    assert.equal(phase(loop, loop), 0)
    assert.equal(phase(-1, loop), (loop - 1) / loop)
  }
})

await test('a baked loop is 64 frames, and an instant blends the frame at or before it with the next, the last with the first', () => {
  assert.equal(frames, 64)
  assert.equal(frameTicks(256), 4)
  assert.equal(frameTicks(512), 8)
  assert.equal(frameTicks(1024), 16)
  const out = new Float64Array(3)
  frameAt(0, 0, 256, out)
  assert.deepEqual([...out], [0, 1, 0])
  frameAt(6, 0, 256, out)
  assert.deepEqual([...out], [1, 2, 0.5])
  frameAt(253, 0.5, 256, out)
  assert.deepEqual([...out], [63, 0, 0.375])
  frameAt(256 + 8, 0, 256, out)
  assert.deepEqual([...out], [2, 3, 0])
  frameAt(24, 0, 1024, out)
  assert.deepEqual([...out], [1, 2, 0.5])
})

await test('a guide passes through its stops, never jumps, and meets itself when it has passed them all', () => {
  const size = 1024
  for (const count of [4, 8, 9]) {
    for (const key of [12.9898, 78.233]) {
      assert.ok(Math.abs(nearest(guide(0, count, key, size), guide(count, count, key, size), size)) < 1e-6)
      let last = guide(0, count, key, size)
      let fastest = 0
      for (let at = 0.01; at <= count + 1e-9; at += 0.01) {
        const place = guide(at, count, key, size)
        assert.ok(place >= 0 && place < size)
        fastest = Math.max(fastest, Math.abs(nearest(last, place, size)))
        last = place
      }
      // A step of a hundredth of a stop never moves the guide more than a few hundredths of the tile
      assert.ok(fastest < size * 0.04, `the guide moves ${fastest} in a hundredth of a stop`)
    }
  }
})
