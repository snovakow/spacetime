import assert from 'node:assert/strict'
import test from 'node:test'
import { angleAfter, crossing, drawnAs, placeOn, spanAtClock, turnsASecond } from './scale.ts'

// Plain numbers, which no game is named for: a speed in metres a second, a year of 365.25 days in seconds, and
// clocks as the seconds that pass in a second of play
const speed = 299792458
const year = 31557600
const week = 604800

const near = (value: number, wanted: number, within: number): void => assert.ok(Math.abs(value - wanted) <= within, `${value} is not within ${within} of ${wanted}`)

await test('a place on a ladder is the powers of ten above its foot', () => {
  assert.equal(placeOn(1e-18, 1e-18), 0)
  assert.equal(placeOn(1, 1e-27), 27)
  assert.equal(placeOn(1e26, 1e-18), 44)
  assert.equal(placeOn(1e18, 1e-27), 45)
  near(placeOn(5e9, 100), 7.699, 0.0005)
})

await test('the time to cross a size at a rate: a metre at that speed takes 3.3 billionths of a second', () => {
  near(crossing(1, speed), 3.3356e-9, 1e-13)
  assert.equal(Number(crossing(1, speed).toPrecision(2)), 3.3e-9)
  // That speed is 8.48 powers of ten of metres to the second, which is how far every crossing drops
  near(placeOn(1, crossing(1, speed)), 8.477, 0.0005)
  near(placeOn(crossing(1e-18, speed), 1e-27), 0.523, 0.0005)
  near(placeOn(1e18, crossing(1e26, speed)), 0.477, 0.0005)
})

await test('what a span comes to at a clock', () => {
  // At a picosecond to the second a second comes to about 32,000 years
  near(spanAtClock(1, 1e-12) / year, 31689, 1)
  // At a week to the second 2.5 billion seconds come to about 69 minutes, and 225 million years to about 370 years
  near(spanAtClock(2.5e9, week) / 60, 68.89, 0.01)
  near(spanAtClock(225e6 * year, week) / year, 372.02, 0.01)
  assert.equal(spanAtClock(1, 1), 1)
})

await test('a hand turns once a second where its period is the focus, and ten times slower a power up', () => {
  assert.equal(turnsASecond(1e9, 1e9), 1)
  assert.equal(turnsASecond(1e10, 1e9), 0.1)
  assert.equal(turnsASecond(1e8, 1e9), 10)
  // At a millisecond to the second a hand that turns once a second has turned 0.06 of a circle after sixty seconds
  near(angleAfter(1, 1e-3, 60), 0.06, 1e-12)
  near(angleAfter(1e9, 1e9, 2.5), 2.5, 1e-12)
  assert.equal(angleAfter(1e16, 1e9, 0), 0)
})

await test('a hand is drawn as a solid ring past three turns a second, and still where a minute hardly moves it', () => {
  assert.equal(drawnAs(1), 'turning')
  assert.equal(drawnAs(3), 'turning')
  assert.equal(drawnAs(3.001), 'ring')
  assert.equal(drawnAs(10), 'ring')
  assert.equal(drawnAs(1e20), 'ring')
  assert.equal(drawnAs(0.1), 'turning')
  assert.equal(drawnAs(1e-4), 'turning')
  assert.equal(drawnAs(1e-5), 'still')
  assert.equal(drawnAs(0), 'still')
  // It turns the same either way round
  assert.equal(drawnAs(-10), 'ring')
  // With the focus at a billion seconds: a hand seven powers up stands still, and the one at a second is a ring
  assert.equal(drawnAs(turnsASecond(1e16, 1e9)), 'still')
  assert.equal(drawnAs(turnsASecond(1, 1e9)), 'ring')
  // Up the ladder from the focus, each ten times slower: four turn, and from the fifth they stand
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((up) => drawnAs(turnsASecond(10 ** (9 + up), 1e9))), ['turning', 'turning', 'turning', 'turning', 'turning', 'still', 'still'])
  // And down it, only the focus's own hand is slow enough to follow
  assert.deepEqual([0, 1, 2].map((down) => drawnAs(turnsASecond(10 ** (9 - down), 1e9))), ['turning', 'ring', 'ring'])
})
