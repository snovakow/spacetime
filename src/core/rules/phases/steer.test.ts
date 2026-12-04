import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { steer } from './steer.ts'

// The fixture's strip, eight wide, with nothing on it
const open = levelWith({ gates: [], pickups: [] })

// Where the centre stands across the strip after each of some ticks, steered at one place throughout
function crossing(ticks: number, to: number, options: Partial<RunOptions> = {}): number[] {
  const run = createRun(open, { seed: 1, ...options })
  return Array.from({ length: ticks }, () => {
    run.advance(tickLength, { steer: to, pace: 0 })
    return run.world.centre.x
  })
}

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9

await test('steering moves the centre across at its limited rate, and no further than asked', () => {
  assert.equal(steer.tuning.rate, 12)
  assert.equal(tuning.phases.steer.rate, 12)
  const across = crossing(30, 1)
  // A fifth of a unit a tick, which is twelve a second, to the right edge four units off
  across.slice(0, 20).forEach((x, tick) => assert.ok(near(x, (tick + 1) * 0.2), `tick ${tick}: ${x}`))
  across.slice(20).forEach((x) => assert.equal(x, 4))
  const back = crossing(30, -0.5)
  back.slice(0, 10).forEach((x, tick) => assert.ok(near(x, -(tick + 1) * 0.2), `tick ${tick}: ${x}`))
  back.slice(10).forEach((x) => assert.equal(x, -2))
})

await test('the centre stays where it was steered to, and comes back when the intent does', () => {
  const run = createRun(open, { seed: 1 })
  for (let tick = 0; tick < 30; tick++) run.advance(tickLength, { steer: 0.5, pace: 0 })
  assert.equal(run.world.centre.x, 2)
  for (let tick = 0; tick < 30; tick++) run.advance(tickLength, { steer: 0.5, pace: 0 })
  assert.equal(run.world.centre.x, 2)
  run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(near(run.world.centre.x, 1.8))
})

await test('an intent past an edge asks for the edge, and one that is no number for nothing', () => {
  assert.equal(crossing(40, 7).at(-1), 4)
  assert.equal(crossing(40, -Infinity).at(-1), -4)
  const run = createRun(open, { seed: 1 })
  for (let tick = 0; tick < 5; tick++) run.advance(tickLength, { steer: 1, pace: 0 })
  run.advance(tickLength, { steer: Number.NaN, pace: 0 })
  assert.ok(near(run.world.centre.x, 1))
})

await test('steering is in real time: the pace leaves it as it is', () => {
  // A rule made here, which sets the pace as the run begins
  const hurried: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => null, parse: () => null, begin: (world) => void (world.pace = 2) } } }
  const run = createRun(open, { seed: 1, kinds: hurried, rules: ['pace'] })
  run.advance(tickLength, { steer: 1, pace: 0 })
  assert.equal(run.pace, 2)
  assert.ok(near(run.world.centre.x, 0.2))
  assert.ok(near(run.world.centre.s, (2 * 10) / 60))
})

await test('the rate is a number of the run, which a game, a level or a trait may change', () => {
  const quick = crossing(5, 1, { tuning: { phases: { steer: { rate: 24 } } } })
  quick.forEach((x, tick) => assert.ok(near(x, (tick + 1) * 0.4)))
  const slow = createRun(levelWith({ gates: [], pickups: [], tuning: { phases: { steer: { rate: 6 } } } }), { seed: 1, tuning: { phases: { steer: { rate: 24 } } } })
  slow.advance(tickLength, { steer: 1, pace: 0 })
  assert.ok(near(slow.world.centre.x, 0.1), "the level's own number is laid over the game's")
})
