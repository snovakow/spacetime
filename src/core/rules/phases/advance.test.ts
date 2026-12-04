import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import type { BossState } from '../world.ts'
import { advance, ahead, arrived, courseLength, travelled } from './advance.ts'

const open = levelWith({ gates: [], pickups: [] })
// The fixture reshaped into a run back: out to 300, and back to finish at 100
const back = levelWith({ gates: [], pickups: [], turn: { at: 300, to: 100 } })
// And into a stand
const stand = levelWith({ gates: [], pickups: [], stand: true })

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => all.push({ kind, s, x, amount, tick }))
  return all
}

const foremost = (run: Run): number => Math.max(...run.world.units.s.subarray(0, run.world.units.count))
const boss = (s: number): BossState => ({ state: new Float32Array(4), index: 0, health: 40, s, x: 0, attack: -1, since: 0 })

await test('the centre advances at the level\'s speed', () => {
  const run = createRun(open, { seed: 1 })
  drive(run, 1)
  assert.ok(Math.abs(run.world.centre.s - 10 / 60) < 1e-12)
  drive(run, 59)
  assert.ok(Math.abs(run.world.centre.s - 10) < 1e-9)
  assert.equal(run.world.heading, 1)
  assert.equal(run.world.turned, -1)
})

await test('the pace and the flow scale the advance', () => {
  const hurried: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => null, parse: () => null, begin: (world) => void (world.pace = 1.5) } } }
  const fast = createRun(open, { seed: 1, kinds: hurried, rules: ['pace'] })
  drive(fast, 60)
  assert.ok(Math.abs(fast.world.centre.s - 15) < 1e-9)
  const eased = createRun(open, { seed: 1 })
  eased.world.flow = 0.5
  drive(eased, 60)
  assert.ok(Math.abs(eased.world.centre.s - 5) < 1e-9)
})

await test('a meeting slows the advance by the number the phase that finds meetings keeps, once it keeps one', () => {
  const met = createRun(open, { seed: 1 })
  met.world.meeting = true
  drive(met, 60)
  assert.ok(Math.abs(met.world.centre.s - 10) < 1e-9, 'with no such number, a meeting slows nothing')
  // The number is laid over the run's own, as a game or a level would lay it
  const slowing = { phases: { contact: { slow: 0.25 } } }
  const slowed = createRun(open, { seed: 1, tuning: slowing })
  slowed.world.meeting = true
  drive(slowed, 60)
  assert.ok(Math.abs(slowed.world.centre.s - 2.5) < 1e-9)
  slowed.world.meeting = false
  drive(slowed, 60)
  assert.ok(Math.abs(slowed.world.centre.s - 12.5) < 1e-9)
})

await test('a mass that is gone advances no further', () => {
  const run = createRun(open, { seed: 1 })
  drive(run, 30)
  run.world.count = 0
  drive(run, 30)
  assert.ok(Math.abs(run.world.centre.s - 5) < 1e-9)
})

await test('a run back turns once, at its turn, with one turn cue', () => {
  const run = createRun(back, { seed: 1 })
  let turnedIn = -1
  while (!run.result) {
    const before = run.world.heading
    drive(run, 1)
    if (run.world.heading !== before) {
      assert.equal(turnedIn, -1, 'it turned a second time')
      turnedIn = run.tick - 1
      assert.equal(run.world.centre.s, 300, 'the centre stops at the turn')
      assert.ok(run.world.centre.lastS < 300)
    }
    assert.ok(run.world.centre.s <= 300)
  }
  // Three hundred units at a sixth of a unit a tick, give or take the tick the sum of sixths falls in
  assert.ok(Math.abs(turnedIn - 1800) <= 1, `turned in tick ${turnedIn}`)
  assert.equal(run.world.heading, -1)
  assert.equal(run.world.turned, turnedIn)
  const turns = cuesOf(run).filter((cue) => cue.kind === 'turn')
  assert.deepEqual(turns, [{ kind: 'turn', s: 300, x: 0, amount: 0, tick: turnedIn }])
})

await test('a run back finishes at its finish place, with progress climbing all the way', () => {
  const run = createRun(back, { seed: 1 })
  assert.equal(run.progress, 0)
  let last = 0
  while (!run.result) {
    drive(run, 1)
    assert.ok(run.progress > last, `progress fell or stood still in tick ${run.tick - 1}`)
    last = run.progress
  }
  assert.equal(run.result.finished, true)
  assert.equal(run.result.progress, 1)
  assert.equal(run.progress, 1)
  assert.equal(run.world.centre.s, 100)
  // Out 300 and back 200, at ten a second
  assert.ok(Math.abs(run.result.ticks - 3000) <= 2, `${run.result.ticks} ticks`)
  drive(run, 30)
  assert.equal(run.world.centre.s, 100, 'it stays at its finish')
})

await test('a course is measured along the way the mass travels', () => {
  assert.equal(courseLength(open.play), 500)
  assert.equal(courseLength(back.play), 500)
  const run = createRun(back, { seed: 1 })
  drive(run, 900)
  const { world } = run
  const here = world.centre.s
  assert.ok(Math.abs(here - 150) < 1e-6)
  assert.equal(travelled(world, back.play), here)
  assert.equal(arrived(world, back.play), false)
  // Ahead on the way out; behind, and so passed on the way back; behind and nearer the start than the finish,
  // and past the turn, which are passed no more
  assert.equal(ahead(world, back.play, 200), 200 - here)
  assert.equal(ahead(world, back.play, 300), 300 - here)
  assert.equal(ahead(world, back.play, 120), 600 - here - 120)
  assert.equal(ahead(world, back.play, 100), 600 - here - 100)
  assert.equal(ahead(world, back.play, 99), -1)
  assert.equal(ahead(world, back.play, 301), -1)
  drive(run, 1200)
  const after = world.centre.s
  assert.equal(world.heading, -1)
  assert.ok(Math.abs(after - 250) < 0.5)
  assert.equal(travelled(world, back.play), 600 - after)
  assert.equal(ahead(world, back.play, 200), after - 200)
  assert.equal(ahead(world, back.play, 100), after - 100)
  assert.equal(ahead(world, back.play, 99), -1)
  assert.equal(ahead(world, back.play, 260), -1)
  drive(run, 1200)
  assert.equal(arrived(world, back.play), true)

  // On a level that does not turn, what is behind is passed no more
  const straight = createRun(open, { seed: 1 })
  drive(straight, 600)
  assert.equal(ahead(straight.world, open.play, 400), 400 - straight.world.centre.s)
  assert.equal(ahead(straight.world, open.play, 50), -1)
  assert.equal(arrived(straight.world, open.play), false)
})

await test('in a stand the mass halts short of a boss, stays where it halted, and goes on once the boss is gone', () => {
  assert.equal(advance.tuning.meet, 4)
  assert.equal(tuning.phases.advance.meet, 4)
  const run = createRun(stand, { seed: 1, mass: 60 })
  drive(run, 120)
  assert.ok(foremost(run) > run.world.centre.s + 0.5, 'the foremost unit stands ahead of the centre')
  run.world.boss = boss(100)

  // It comes on at its speed, and stops with its foremost unit short of the boss by the phase's number
  let nearest = Infinity
  for (let tick = 0; tick < 900; tick++) {
    drive(run, 1)
    nearest = Math.min(nearest, 100 - foremost(run))
  }
  const halt = run.world.centre.s
  assert.ok(nearest > 4 - 1e-3 && nearest < 4.2, `it came within ${nearest} of the boss`)
  assert.ok(halt > 90 && halt < 96, `the centre halted at ${halt}`)
  assert.equal(run.result, null)

  // Its own foremost unit falls back as the mass thins, and the centre does not make up the ground
  const reached = foremost(run)
  run.world.count = 6
  for (let tick = 0; tick < 240; tick++) {
    drive(run, 1)
    assert.equal(run.world.centre.s, halt)
  }
  assert.ok(foremost(run) < reached - 0.5, `the foremost unit stood at ${reached} and stands at ${foremost(run)}`)

  // The boss falls, and the mass goes on; the next boss halts it anew
  run.world.boss = null
  drive(run, 60)
  assert.ok(Math.abs(run.world.centre.s - halt - 10) < 1e-6)
  run.world.boss = boss(200)
  drive(run, 900)
  assert.ok(run.world.centre.s > 190 && run.world.centre.s < 196)
  assert.ok(Math.abs(200 - foremost(run) - 4) < 0.01)
})

await test('a boss halts only a stand, and a boss behind the mass halts nothing', () => {
  const run = createRun(open, { seed: 1, mass: 60 })
  run.world.boss = boss(100)
  drive(run, 900)
  assert.ok(Math.abs(run.world.centre.s - 150) < 1e-6)
})

await test('a blocker that rides keeps its distance at every tick, past the strip\'s end', () => {
  const level = levelWith({ gates: [], pickups: [], stand: true, blockers: [{ count: 10, s: 12, x: 0, width: 4, rides: true }, { count: 10, s: 80, x: 2, width: 2 }] })
  const run = createRun(level, { seed: 1 })
  assert.equal(run.world.blockers[0].s, 12)
  while (!run.result) {
    drive(run, 1, 0.5)
    assert.equal(run.world.blockers[0].s, run.world.centre.s + 12)
    assert.equal(run.world.blockers[1].s, 80)
  }
  assert.equal(run.world.centre.s, 500)
  assert.equal(run.world.blockers[0].s, 512)
  assert.equal(run.world.blockers[0].x, 0)
})
