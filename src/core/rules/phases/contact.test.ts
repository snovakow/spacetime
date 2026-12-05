import assert from 'node:assert/strict'
import test from 'node:test'
import type { Behaviour } from '../behaviours/behaviour.ts'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Cast, Gate, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Result, Run, RunOptions } from '../run.ts'
import { createRun, playThrough } from '../run.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { contact, trade } from './contact.ts'

// A behaviour and two verbs made here, so that the phase is tested on its own and stays so however the
// registry's kinds are built. One verb gives the phase's own trade for a touch, and tells the pilot what a body
// would cost; the other only counts its touches, so that a meeting can be watched with nothing lost in it
const stay: Behaviour = { built: true, tuning: {}, move() {} }
const walk: Behaviour<{ readonly speed: number }> = { built: true, tuning: {}, move: (world, body, spec, _numbers, context) => void (world.bodies.s[body] -= spec.speed * context.dt) }
const bite: Verb = {
  built: true,
  tuning: {},
  touch: (world, _unit, body, context) => trade(world, body, context),
  weigh: (world, _spec, target) => (target.body === undefined ? 0 : -Math.min(world.count, world.bodies.strength[target.body])),
}
const touched: number[] = []
const brush: Verb = { built: true, tuning: {}, touch: (world) => void touched.push(world.tick) }
const tables: Kinds = { ...kinds, behaviours: { stay, walk }, verbs: { bite, brush } }

const cast = (kind: string, strength: number, more: object = {}): Cast<Specs> => ({ kind, strength, ...more })
const gate = (kind: string, by: number, s: number): Gate<Specs> => ({ kind, ...{ by }, s, x: 0, width: 3 })
const level = (more: Partial<Play<Specs>>): ReturnType<typeof levelWith> => levelWith({ gates: [], pickups: [], verb: { kind: 'bite' }, ...more })

function start(more: Partial<Play<Specs>>, options: Partial<RunOptions> = {}): Run {
  touched.length = 0
  return createRun(level(more), { seed: 1, kinds: tables, ...options })
}

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run, ...only: CueKind[]): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => void (only.length === 0 || only.includes(kind) ? all.push({ kind, s, x, amount, tick }) : 0))
  return all
}

const total = (cues: readonly { amount: number }[]): number => cues.reduce((sum, cue) => sum + cue.amount, 0)

await test("the phase's numbers are its own, and neutral: a meeting slows nothing, and a touch costs each side what the other has", () => {
  assert.deepEqual(contact.tuning, { slow: 1, toll: 1, thorn: 1, reach: 0.4 })
  assert.deepEqual(tuning.phases.contact, contact.tuning)
})

await test('a unit that touches a body trades with it, one for one, and a tick of touches queues one loss', () => {
  // Four in a row across the mass's way, each of one
  const run = start({ cast: { guard: cast('stay', 1) }, bodies: [{ cast: 'guard', s: 20, x: 0, width: 1.26, count: 4, counted: true }] }, { mass: 10 })
  drive(run, 100)
  assert.equal(run.count, 10, 'nothing before the mass is there')
  drive(run, 60)
  assert.equal(run.count, 6)
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.world.units.count, 6, 'the units follow the count')
  assert.equal(run.world.groups[0], 0)
  const kills = cuesOf(run, 'kill')
  assert.deepEqual(kills.map((cue) => [cue.s, cue.amount]), [[20, 1], [20, 1], [20, 1], [20, 1]])
  // One loss for each tick in which the mass was touched, with what that tick took
  const losses = cuesOf(run, 'loss')
  assert.equal(total(losses), 4)
  assert.deepEqual(losses.map((cue) => cue.tick), [...new Set(kills.map((cue) => cue.tick))])
  for (const loss of losses) assert.equal(loss.amount, total(kills.filter((cue) => cue.tick === loss.tick)))
})

await test('a body the mass cannot pay for ends it, and has lost only what the mass had', () => {
  const run = start({ cast: { guard: cast('stay', 5) }, bodies: [{ cast: 'guard', s: 20, x: 0, width: 0.1, count: 1, counted: true }] }, { mass: 3 })
  drive(run, 200)
  assert.deepEqual([run.result?.finished, run.result?.count], [false, 0])
  assert.equal(run.world.bodies.strength[0], 2)
  assert.equal(run.world.groups[0], 2)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['hit', 3], ['loss', 3], ['lost', 0]])
})

await test('the toll scales what a touch costs the mass, and what is owed short of one is kept for the next', () => {
  const halved = { tuning: { phases: { contact: { toll: 0.5 } } }, mass: 10 }
  const bodies = [
    { cast: 'guard', s: 20, x: 0, width: 0.84, count: 3 },
    { cast: 'guard', s: 40, x: 0, width: 0.1, count: 1 },
  ]
  const run = start({ cast: { guard: cast('stay', 1) }, bodies }, halved)
  drive(run, 180)
  assert.equal(run.world.bodies.count, 1)
  assert.equal(run.count, 9, 'three touches at a half each: one is paid, and a half is owed')
  drive(run, 120)
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.count, 8, 'and the fourth makes the half up')
  assert.equal(total(cuesOf(run, 'loss')), 2)
  assert.equal(total(cuesOf(run, 'kill')), 4, 'the bodies lose what they had, whatever the mass pays')
})

await test('the thorn scales what a touch costs the body', () => {
  const run = start({ cast: { guard: cast('stay', 4) }, bodies: [{ cast: 'guard', s: 20, x: 0, width: 0.1, count: 1 }] }, { tuning: { phases: { contact: { thorn: 2 } } }, mass: 10 })
  drive(run, 200)
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.count, 8, 'a body of four is spent by two of the mass')
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['kill', 4], ['loss', 2]])
})

await test('a meeting slows the advance by its number and no more: on the tick after any unit met a body, and on no other', () => {
  const watch = (options: Partial<RunOptions>): { moved: number[]; met: boolean[]; run: Run } => {
    const run = start({ verb: { kind: 'brush' }, cast: { guard: cast('stay', 1) }, bodies: [{ cast: 'guard', s: 5, x: 0, width: 0.1, count: 1 }] }, options)
    const moved: number[] = []
    const met: boolean[] = []
    for (let tick = 0; tick < 90; tick++) {
      const before = run.world.centre.s
      met.push(run.world.meeting)
      drive(run, 1)
      moved.push(run.world.centre.s - before)
    }
    return { moved, met, run }
  }
  const stride = 10 * tickLength
  const slowed = watch({ tuning: { phases: { contact: { slow: 0.5 } } } })
  slowed.moved.forEach((moved, tick) => assert.ok(Math.abs(moved - stride * (slowed.met[tick] ? 0.5 : 1)) < 1e-9, `tick ${tick} moved ${moved}`))
  // The one unit is in reach of the body from 4.6 to 5.4: one stretch of ticks, each of which the verb was asked about
  const first = slowed.met.indexOf(true)
  const last = slowed.met.lastIndexOf(true)
  assert.ok(first > 0 && last < 89)
  assert.ok(slowed.met.slice(first, last + 1).every((met) => met), 'the meeting lasts while the unit is in reach, and ends when it is past')
  assert.deepEqual(touched, Array.from({ length: last - first + 1 }, (_, at) => first - 1 + at), 'a meeting is a tick in which a unit touched a body')
  // At half the advance the reach takes about twice the ticks to cross
  assert.ok(last - first + 1 >= 9 && last - first + 1 <= 11, `the meeting lasted ${last - first + 1} ticks`)
  assert.equal(slowed.run.count, 1, 'and a meeting costs nothing by itself')

  // The phase's own number is neutral: the meeting is found, and slows nothing
  const neutral = watch({})
  assert.ok(neutral.met.some((met) => met))
  assert.ok(neutral.moved.every((moved) => Math.abs(moved - stride) < 1e-9))
  assert.ok(neutral.met.filter((met) => met).length < last - first + 1)
})

await test('a body out of reach of every unit is no meeting, beside the mass or among its ranks', () => {
  const run = start({ verb: { kind: 'brush' }, cast: { guard: cast('stay', 1) }, bodies: [{ cast: 'guard', s: 20, x: 3, width: 0.1, count: 1 }] }, { mass: 10 })
  for (let tick = 0; tick < 300; tick++) {
    drive(run, 1)
    assert.equal(run.world.meeting, false)
  }
  assert.deepEqual(touched, [])
})

await test('the count changes only by the cues that say so', () => {
  const run = start(
    {
      gates: [gate('add', 5, 30), gate('subtract', 4, 90)],
      cast: { guard: cast('stay', 2), walker: cast('walk', 1, { speed: 4 }) },
      bodies: [
        { cast: 'guard', s: 60, x: 0, width: 1.26, count: 6 },
        { cast: 'walker', s: 200, x: 0, width: 2, count: 9 },
      ],
    },
    { mass: 30 },
  )
  let seen = 0
  let changes = 0
  for (let tick = 0; tick < 1500 && !run.result; tick++) {
    const before = run.count
    drive(run, 1)
    let gained = 0
    let lost = 0
    seen = run.cues.read(seen, (kind, _s, _x, amount) => {
      if (kind === 'gate') gained += amount
      if (kind === 'loss') lost += amount
    })
    assert.equal(run.count - before, gained - lost, `in tick ${tick}`)
    if (run.count !== before) changes += 1
  }
  assert.ok(changes > 5, 'and it changed, by gates and by touches')
  // The gate, the six guards of two and the nine walkers of one, and the gate that takes four
  assert.equal(run.count, 30 + 5 - 12 - 9 - 4)
})

await test('the pilot keeps the whole mass clear of a body, and a run that is not steered pays for it', () => {
  // A line across the left three quarters of the strip, and open ground on its right
  const line = level({ cast: { guard: cast('stay', 1) }, bodies: [{ cast: 'guard', s: 60, x: -1.5, width: 4.6, count: 12 }] })
  const play = (pilot: RunOptions['pilot']): Result => playThrough(line, { seed: 1, kinds: tables, mass: 5, pilot })
  assert.equal(play(true).count, 5)
  const unsteered = play(false)
  assert.ok(unsteered.count < 5 && unsteered.count > 0, `not steered, it ends on ${unsteered.count}`)
  // And a pilot that seeks the worst finds the bodies, which end it
  assert.equal(play('worst').finished, false)
})
