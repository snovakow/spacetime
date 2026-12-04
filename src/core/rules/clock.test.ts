import assert from 'node:assert/strict'
import test from 'node:test'
import { createClock, tickLength } from './clock.ts'

// The ticks a clock gives over a time played at a steady frame rate, with as many frames as fill it
function ticksAt(rate: number, seconds: number, most = 5): number {
  const clock = createClock()
  let ticks = 0
  for (let frame = 0; frame < rate * seconds; frame++) ticks += clock.take(1 / rate, most)
  return ticks
}

await test('a tick is a sixtieth of a second', () => {
  assert.equal(tickLength, 1 / 60)
})

await test('the same played time is the same number of ticks at 30, 60 and 120 frames a second', (t) => {
  for (const seconds of [1, 20, 60, 225]) {
    const counted = [30, 60, 120].map((rate) => ticksAt(rate, seconds))
    t.diagnostic(`${seconds} seconds played: ${counted[0]} ticks at 30 frames a second, ${counted[1]} at 60, ${counted[2]} at 120`)
    assert.deepEqual(counted, [seconds * 60, seconds * 60, seconds * 60])
  }
})

await test('at a frame rate that is no part of sixty, the ticks keep to the time played', () => {
  for (const rate of [24, 50, 75, 90, 144, 165, 240]) {
    assert.ok(Math.abs(ticksAt(rate, 60) - 3600) <= 1, `${rate} frames a second gave ${ticksAt(rate, 60)} ticks`)
  }
  // Frames of uneven length, which add up to twelve seconds
  const clock = createClock()
  let ticks = 0
  for (let frame = 0; frame < 300; frame++) ticks += clock.take(frame % 3 === 0 ? 0.07 : 0.025, 5)
  assert.ok(Math.abs(ticks - 720) <= 1, `${ticks} ticks`)
})

await test('what is short of a tick is kept for the next frame, and shown as how far past the last tick the time is', () => {
  const clock = createClock()
  assert.equal(clock.alpha, 0)
  assert.equal(clock.take(tickLength / 2, 5), 0)
  assert.equal(clock.alpha, 0.5)
  assert.equal(clock.take(tickLength / 2, 5), 1)
  assert.equal(clock.alpha, 0)
  assert.equal(clock.take(tickLength * 2.25, 5), 2)
  assert.ok(Math.abs(clock.alpha - 0.25) < 1e-9)
  for (let frame = 0; frame < 1000; frame++) {
    clock.take(0.0123, 5)
    assert.ok(clock.alpha >= 0 && clock.alpha < 1)
  }
})

await test('a frame that ran long is caught up over a few ticks at the most, and the rest is dropped', () => {
  const clock = createClock()
  assert.equal(clock.take(1, 5), 5)
  assert.equal(clock.alpha, 0)
  assert.equal(clock.take(tickLength, 5), 1)
  assert.equal(clock.take(tickLength * 5, 5), 5)
  assert.equal(clock.take(tickLength * 3, 2), 2)
  assert.equal(clock.alpha, 0)
})

await test('a frame that took no time, or none that can be read, takes no tick', () => {
  const clock = createClock()
  assert.equal(clock.take(0, 5), 0)
  assert.equal(clock.take(-1, 5), 0)
  assert.equal(clock.take(Number.NaN, 5), 0)
  assert.equal(clock.alpha, 0)
})
