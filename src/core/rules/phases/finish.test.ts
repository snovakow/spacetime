import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { finish, resultOf } from './finish.ts'

// The fixture's strip with nothing on it, and stars at twenty and fifty
const open = levelWith({ gates: [], pickups: [], stars: [20, 50] })

const toResult = (run: Run): void => {
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
}

// Asked this way, so that a run found still playing is not taken by the compiler to stay so
const playing = (run: Run): boolean => run.result === null

function cuesOf(run: Run): { kind: CueKind; amount: number; tick: number }[] {
  const all: { kind: CueKind; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, _s, _x, amount, tick) => all.push({ kind, amount, tick }))
  return all
}

await test('any mass at the end of its course finishes the level, for one star', () => {
  const run = createRun(open, { seed: 1 })
  assert.equal(resultOf(run.world), null)
  toResult(run)
  assert.deepEqual(run.result, { finished: true, count: 1, stars: 1, ticks: run.result?.ticks, progress: 1 })
  // Five hundred units at a sixth of a unit a tick, give or take the tick the sum of sixths falls in
  assert.ok(Math.abs((run.result?.ticks ?? 0) - 3000) <= 1, `${run.result?.ticks} ticks`)
  assert.equal(run.world.centre.s, 500)
  assert.equal(run.tick, run.result?.ticks, 'the ticks of a result count the tick it ended in')
  assert.equal(resultOf(run.world), run.result)
})

await test('stars come at their counts: the second at the first count, and the third, critical mass, at the second', () => {
  const stars = (mass: number): number => {
    const run = createRun(open, { seed: 1, mass })
    toResult(run)
    assert.equal(run.result?.count, mass)
    return run.result?.stars ?? -1
  }
  assert.deepEqual([1, 19, 20, 21, 49, 50, 51, 4000].map(stars), [1, 1, 2, 2, 2, 3, 3, 3])
})

await test('the finish queues a cue for each star, one for critical mass where it is reached, and one for the finish', () => {
  const said = (mass: number): (string | number)[][] => {
    const run = createRun(open, { seed: 1, mass })
    toResult(run)
    const cues = cuesOf(run)
    assert.ok(cues.every((cue) => cue.tick === run.tick - 1), 'all in the tick the level ended in')
    return cues.map((cue) => [cue.kind, cue.amount])
  }
  assert.deepEqual(said(5), [['star', 1], ['finish', 5]])
  assert.deepEqual(said(20), [['star', 1], ['star', 2], ['finish', 20]])
  assert.deepEqual(said(50), [['star', 1], ['star', 2], ['star', 3], ['critical', 50], ['finish', 50]])
})

await test('a level ends once, and the world steps on after its result', () => {
  const run = createRun(open, { seed: 1, mass: 50 })
  toResult(run)
  const result = run.result
  const cues = cuesOf(run).length
  const ended = run.tick
  for (let tick = 0; tick < 300; tick++) run.advance(tickLength, { steer: 1, pace: 0 })
  assert.equal(run.result, result)
  assert.equal(cuesOf(run).length, cues)
  assert.equal(run.tick, ended + 300)
  // Not even a mass emptied after it finished is a loss
  run.world.count = 0
  run.advance(tickLength, { steer: 0, pace: 0 })
  assert.equal(run.result, result)
  assert.equal(result?.finished, true)
})

await test('a mass that is gone has lost the level, where it stood', () => {
  const run = createRun(open, { seed: 1, mass: 30 })
  for (let tick = 0; tick < 600; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  run.world.count = -4
  run.advance(tickLength, { steer: 0, pace: 0 })
  assert.deepEqual(run.result, { finished: false, count: 0, stars: 0, ticks: 601, progress: run.result?.progress })
  assert.ok(Math.abs((run.result?.progress ?? 0) - 0.2) < 1e-3)
  assert.equal(run.count, 0)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount, cue.tick]), [['lost', 0, 600]])
})

await test('a mass that is emptied in the tick it arrives has lost', () => {
  const run = createRun(open, { seed: 1, mass: 30 })
  while (run.world.centre.s < 499.7) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(playing(run))
  run.world.count = 0
  toResult(run)
  assert.equal(run.result?.finished, false)
})

await test('a run past the limit ends unfinished, as a loss', () => {
  assert.equal(finish.tuning.limit, 13500)
  assert.equal(tuning.phases.finish.limit, 13500)
  // A level too long to finish inside a limit of six hundred ticks, which the level lays over the core's
  const long = levelWith({ gates: [], pickups: [], tuning: { phases: { finish: { limit: 600 } } } })
  const run = createRun(long, { seed: 1, mass: 30 })
  for (let tick = 0; tick < 599; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(playing(run))
  run.advance(tickLength, { steer: 0, pace: 0 })
  assert.deepEqual(run.result, { finished: false, count: 30, stars: 0, ticks: 600, progress: run.result?.progress })
  assert.ok(Math.abs((run.result?.progress ?? 0) - 0.2) < 1e-3)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount, cue.tick]), [['lost', 30, 599]])
  // The mass stands, and plays on
  for (let tick = 0; tick < 60; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(run.world.centre.s > 109)
  assert.equal(run.result?.ticks, 600)

  // A mass that stands still for ever, as one halted by a boss it cannot fell, ends at the core's own limit
  const stuck = createRun(levelWith({ gates: [], pickups: [], stand: true }), { seed: 1 })
  stuck.world.boss = { state: new Float32Array(4), index: 0, health: 1, s: 50, x: 0, attack: -1, since: 0 }
  toResult(stuck)
  assert.deepEqual(stuck.result, { finished: false, count: 1, stars: 0, ticks: 13500, progress: stuck.result?.progress })
  assert.ok((stuck.result?.progress ?? 1) < 0.1)
})

await test('a course that turns ends at its finish place on the way back, and not as it passes it on the way out', () => {
  const back = levelWith({ gates: [], pickups: [], turn: { at: 300, to: 100 } })
  const run = createRun(back, { seed: 1 })
  while (run.world.centre.s < 150) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(playing(run))
  toResult(run)
  assert.equal(run.world.heading, -1)
  assert.equal(run.world.centre.s, 100)
  assert.deepEqual(run.result, { finished: true, count: 1, stars: 1, ticks: run.result?.ticks, progress: 1 })
})
