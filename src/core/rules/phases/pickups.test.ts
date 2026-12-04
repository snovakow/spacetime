import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { PickupStream } from '../level.ts'
import type { Run, RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { pickups } from './pickups.ts'

// Five pickups down the middle line, at 20, 24, 28, 32 and 36
const stream: PickupStream = { s: [20, 36], x: 0, every: 4, value: 1 }

function start(streams: readonly PickupStream[], options: Partial<RunOptions> = {}, turn?: { at: number; to: number }): Run {
  return createRun(levelWith({ gates: [], pickups: streams, ...(turn ? { turn } : {}) }), { seed: 1, ...options })
}

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => all.push({ kind, s, x, amount, tick }))
  return all
}

await test('a pickup is taken when a unit comes within reach of it, and adds what it holds', () => {
  assert.deepEqual(pickups.tuning, { reach: 0.5, gain: 1 })
  assert.deepEqual(tuning.phases.pickups, { reach: 0.5, gain: 1 })
  const run = start([stream])
  assert.equal(run.world.pickups.count, 5)
  // The one unit stands at the centre, so the first is taken as the centre comes within half a unit of it
  drive(run, 116)
  assert.equal(run.count, 1)
  drive(run, 3)
  assert.equal(run.count, 2)
  assert.equal(run.world.pickups.count, 4)
  const cues = cuesOf(run)
  assert.deepEqual(cues.map((cue) => [cue.kind, cue.s, cue.x, cue.amount]), [['pickup', 20, 0, 1]])
  assert.ok(Math.abs(run.world.centre.s - 19.5) < 0.4)
})

await test('pickups are taken once each, and tallied as what the mass has gathered', () => {
  const run = start([stream])
  drive(run, 600)
  assert.equal(run.count, 6)
  assert.equal(run.world.pickups.count, 0)
  assert.deepEqual([...run.world.gathered], [5])
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.s, cue.amount]), [['pickup', 20, 1], ['pickup', 24, 1], ['pickup', 28, 1], ['pickup', 32, 1], ['pickup', 36, 1]])
  const worth = start([{ ...stream, value: 3 }])
  drive(worth, 600)
  assert.equal(worth.count, 16)
  assert.deepEqual([...worth.world.gathered], [15])
})

await test('a pickup beside the mass is left, and any unit of the mass takes one', () => {
  const aside: PickupStream = { s: [20, 36], x: 1.5, every: 4, value: 1 }
  const lone = start([aside])
  drive(lone, 600)
  assert.equal(lone.count, 1)
  assert.equal(lone.world.pickups.count, 5)
  // A mass of thirty stands wide enough for its outer units to reach them, though the centre passes beside
  const wide = start([aside], { mass: 30 })
  drive(wide, 600)
  assert.equal(wide.count, 35)
  assert.equal(wide.world.centre.x, 0)
})

await test('the reach is a number of the run, which a trait may lengthen', () => {
  const aside: PickupStream = { s: [20, 36], x: 0.8, every: 4, value: 1 }
  const short = start([aside])
  drive(short, 600)
  assert.equal(short.count, 1)
  const long = start([aside], { tuning: { phases: { pickups: { reach: 1 } } } })
  drive(long, 600)
  assert.ok(long.count > 1, 'the first is in reach of the lone unit')
})

await test('the gain is a factor on what a pickup gives, and what is no whole unit is carried to the next', () => {
  const run = start([stream], { tuning: { phases: { pickups: { gain: 1.5 } } } })
  drive(run, 600)
  // 1.5, 3, 4.5, 6, 7.5 gathered: the count rises by 1, 2, 1, 2 and 1
  assert.deepEqual(cuesOf(run).map((cue) => cue.amount), [1, 2, 1, 2, 1])
  assert.equal(run.count, 8)
  assert.deepEqual([...run.world.gathered], [7.5])
  const lean = start([stream], { tuning: { phases: { pickups: { gain: 0.5 } } } })
  drive(lean, 600)
  assert.deepEqual(cuesOf(lean).map((cue) => cue.amount), [0, 1, 0, 1, 0])
  assert.equal(lean.count, 3)
})

await test('each type of pickup has its own tally', () => {
  const run = start([stream, { s: [50, 58], x: 0, every: 4, value: 2, type: 2 }])
  assert.equal(run.world.gathered.length, 3)
  assert.deepEqual([...run.world.pickups.type.subarray(0, 8)], [0, 0, 0, 0, 0, 2, 2, 2])
  drive(run, 600)
  assert.deepEqual([...run.world.gathered], [5, 0, 6])
  assert.equal(run.count, 12)
})

await test('a unit a pickup adds is placed where it was gained', () => {
  const run = start([{ s: [20, 20], x: 0.3, every: 4, value: 4 }])
  while (run.count === 1) drive(run, 1)
  const { units } = run.world
  assert.equal(units.count, 5)
  for (let row = 1; row < 5; row++) {
    assert.equal(units.s[row], 20)
    assert.equal(units.x[row], Math.fround(0.3))
    assert.equal(units.lastS[row], 20)
    assert.equal(units.lastX[row], units.x[row])
  }
  drive(run, 180)
  assert.ok(Math.abs(units.s[4] - run.world.centre.s) < 1, 'and eases from there to its slot')
})

await test('on a run back, a pickup left on the way out is taken on the way back', () => {
  const run = start([{ s: [150, 158], x: 2.5, every: 4, value: 1 }], {}, { at: 300, to: 100 })
  while (run.world.heading === 1) drive(run, 1)
  assert.equal(run.count, 1)
  while (!run.result) drive(run, 1, 0.625)
  assert.equal(run.result.count, 4)
  assert.ok(cuesOf(run).filter((cue) => cue.kind === 'pickup').every((cue) => cue.tick > run.world.turned))
})

await test('a mass that is gone takes nothing', () => {
  const run = start([stream])
  drive(run, 60)
  run.world.count = 0
  drive(run, 600)
  assert.equal(run.world.pickups.count, 5)
  assert.equal(run.count, 0)
})

await test('a level places no more pickups than the crowd is made to hold', () => {
  const run = start([{ s: [10, 490], x: 0, every: 1, value: 1 }], { tuning: { capacity: { pickups: 40 } } })
  assert.equal(run.world.pickups.count, 40)
  assert.deepEqual([...run.world.pickups.s.subarray(0, 3)], [10, 11, 12])
})
