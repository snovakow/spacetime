import assert from 'node:assert/strict'
import test from 'node:test'
import type { Behaviour } from '../behaviours/behaviour.ts'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Blocker, Cast, Gate, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Result, Run, RunOptions } from '../run.ts'
import { createRun, playThrough } from '../run.ts'
import type { SetPieceKind } from '../setPieces/setPiece.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { longAgo } from '../world.ts'
import { blockers } from './blockers.ts'
import { spend } from './contact.ts'

// A verb, a behaviour and a set piece made here, so that the phase is tested on its own and stays so however
// the registry's kinds are built. The verb gives the phase's own trade when the mass meets a blocker, and tells
// the pilot what one would cost. It can also wear the level's first blocker down from afar, by so much a tick
// between two ticks the level names, as a verb that acts at range would
const ram: Verb<{ readonly chip?: number; readonly from?: number; readonly until?: number }> = {
  built: true,
  tuning: {},
  act(world, spec) {
    const blocker = world.blockers[0]
    if (spec.chip && !blocker.broken && world.tick >= (spec.from ?? 0) && world.tick < (spec.until ?? Infinity)) blocker.count -= spec.chip
  },
  meet: spend,
  weigh: (world, _spec, target) => (target.blocker === undefined ? 0 : -Math.min(world.count, world.blockers[target.blocker].count)),
}
const walk: Behaviour<{ readonly speed: number }> = { built: true, tuning: {}, move: (world, body, spec, _numbers, context) => void (world.bodies.s[body] -= spec.speed * context.dt) }
const prop: SetPieceKind = { built: true, tuning: {}, step() {} }
const tables: Kinds = { ...kinds, verbs: { ram }, behaviours: { walk }, setPieces: { prop } }

const ramming = (more: object = {}): Specs['verb'] => ({ kind: 'ram', ...more })
const add = (by: number, s: number, x: number, width: number): Gate<Specs> => ({ kind: 'add', ...{ by }, s, x, width })
const walker: Cast<Specs> = { kind: 'walk', strength: 1, ...{ speed: 3 } }
// A blocker that stands beside the mass's way, where the mass never comes to it
const beside = (count: number, more: Partial<Blocker> = {}): Blocker => ({ count, s: 30, x: 3.5, width: 0.5, ...more })
const level = (more: Partial<Play<Specs>>): ReturnType<typeof levelWith> => levelWith({ gates: [], pickups: [], verb: ramming(), ...more })

function start(more: Partial<Play<Specs>>, options: Partial<RunOptions> = {}): Run {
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

await test('the phase keeps no number of its own', () => {
  assert.deepEqual(blockers.tuning, {})
  assert.deepEqual(tuning.phases.blockers, {})
})

await test('the mass meets a blocker its centre comes to, pays for its count, and breaks it', () => {
  const run = start({ blockers: [{ count: 12, s: 30, x: 0, width: 3 }] }, { mass: 30 })
  drive(run, 170)
  assert.equal(run.count, 30, 'not before the centre is there')
  assert.deepEqual([run.world.blockers[0].count, run.world.blockers[0].broken, run.world.blockers[0].since], [12, false, longAgo])
  drive(run, 20)
  assert.equal(run.count, 18)
  const state = run.world.blockers[0]
  assert.deepEqual([state.count, state.broken], [0, true])
  const cues = cuesOf(run)
  // What it took is a hit, its breaking carries the count it stood at, and the mass's cost is one loss
  assert.deepEqual(cues.map((cue) => [cue.kind, cue.s, cue.x, cue.amount]), [['hit', 30, 0, 12], ['break', 30, 0, 12], ['loss', 30, 0, 12]])
  assert.equal(state.since, cues[1].tick)
  assert.equal(state.state[3], cues[0].tick, 'the tick it was hit is kept with it')
  assert.equal(run.world.units.count, 18, 'the units follow the count')
  drive(run, 300)
  assert.equal(run.count, 18, 'a broken blocker is met no more')
})

await test('a blocker the centre passes beside is left, and one it comes to from either side is met', () => {
  const passed = start({ blockers: [{ count: 12, s: 30, x: 0, width: 3 }] }, { mass: 30 })
  // The blocker reaches from -1.5 to 1.5, and the centre passes at 2
  drive(passed, 300, 0.5)
  assert.equal(passed.count, 30)
  assert.deepEqual([passed.world.blockers[0].count, passed.world.blockers[0].broken], [12, false])

  // Out along the right, beside it, and back down the middle, onto it
  const back = start({ turn: { at: 100, to: 10 }, blockers: [{ count: 12, s: 30, x: 0, width: 3 }] }, { mass: 30 })
  while (back.world.heading === 1) drive(back, 1, 0.5)
  assert.equal(back.count, 30)
  while (!back.result) drive(back, 1, 0)
  assert.equal(back.result.count, 18)
  assert.ok(cuesOf(back, 'break')[0].tick > back.world.turned)
})

await test("a blocker's count is what is left of it: a mass too small to break it is spent on it, and it stands at the rest", () => {
  const run = start({ blockers: [{ count: 12, s: 30, x: 0, width: 3 }] }, { mass: 5 })
  drive(run, 200)
  assert.deepEqual([run.result?.finished, run.result?.count], [false, 0])
  assert.deepEqual([run.world.blockers[0].count, run.world.blockers[0].broken], [7, false])
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['hit', 5], ['loss', 5], ['lost', 0]])
})

await test('a blocker worn down from afar breaks on the tick its count is gone, wherever the mass stands', () => {
  const run = start({ verb: ramming({ chip: 1 }), blockers: [beside(5)] })
  for (let tick = 0; tick < 4; tick++) {
    drive(run, 1)
    assert.deepEqual([run.world.blockers[0].count, run.world.blockers[0].broken], [4 - tick, false])
  }
  drive(run, 1)
  assert.deepEqual([run.world.blockers[0].count, run.world.blockers[0].broken, run.world.blockers[0].since], [0, true, 4])
  drive(run, 30)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.s, cue.x, cue.amount, cue.tick]), [['break', 30, 3.5, 5, 4]])
  assert.equal(run.count, 1)
})

await test('a sealed gate gives nothing until its blocker breaks', () => {
  const gates = [add(5, 60, 0, 3)]
  const sealing = [beside(3, { frees: { gates: [0] } })]
  // Never broken: the mass passes over the gate
  const kept = start({ gates, blockers: sealing })
  assert.equal(kept.world.gates[0].sealed, true)
  drive(kept, 600)
  assert.deepEqual([kept.count, kept.world.gates[0].sealed, kept.world.gates[0].taken], [1, true, false])
  // Broken before the mass is there: the gate is taken as any other
  const freed = start({ gates, blockers: sealing, verb: ramming({ chip: 1 }) })
  drive(freed, 3)
  assert.equal(freed.world.gates[0].sealed, false)
  drive(freed, 600)
  assert.deepEqual([freed.count, freed.world.gates[0].taken], [6, true])
  // Broken once the mass is past: it was sealed when the mass came to it
  const late = start({ gates, blockers: sealing, verb: ramming({ chip: 1, from: 400 }) })
  drive(late, 600)
  assert.deepEqual([late.count, late.world.gates[0].sealed, late.world.gates[0].taken], [1, false, false])
})

await test('a held group stands until its blocker breaks, and a shut wall opens with it', () => {
  const run = start({
    strip: { length: 500, width: 8, walls: [{ s: [50, 150], x: 0 }] },
    verb: ramming({ chip: 1, from: 60 }),
    cast: { walker },
    bodies: [{ cast: 'walker', s: 200, x: 2, width: 0.84, count: 3, held: true }],
    blockers: [beside(4, { frees: { walls: [0], bodies: [0] } })],
  })
  const crowd = run.world.bodies
  drive(run, 63)
  assert.deepEqual([...crowd.s.subarray(0, 3)], [200, 200, 200], 'it stands while the blocker does')
  assert.deepEqual([run.world.walls[0].open, run.world.walls[0].since, run.world.blockers[0].count], [false, longAgo, 1])
  drive(run, 1)
  assert.equal(run.world.blockers[0].broken, true)
  assert.deepEqual([run.world.walls[0].open, run.world.walls[0].since], [true, 63])
  drive(run, 60)
  assert.ok(Math.abs(crowd.s[0] - (200 - 60 * 3 * tickLength)) < 1e-3, `freed, it walks: it stands at ${crowd.s[0]}`)
})

await test('a turn frees what it names once, on the tick of the turn', () => {
  const run = start({
    strip: { length: 500, width: 8, walls: [{ s: [20, 60], x: -2 }] },
    turn: { at: 100, to: 50, frees: { gates: [0], walls: [0], bodies: [0] } },
    gates: [add(5, 80, 0, 3)],
    cast: { walker },
    bodies: [{ cast: 'walker', s: 300, x: 0, width: 0.84, count: 3, held: true }],
  })
  const crowd = run.world.bodies
  while (run.world.heading === 1) {
    assert.deepEqual([run.world.gates[0].sealed, run.world.walls[0].open, crowd.s[0]], [true, false, 300], `before the turn, in tick ${run.tick}`)
    drive(run, 1)
  }
  // The tick that turned the mass has freed all three
  const turned = run.world.turned
  assert.equal(run.tick, turned + 1)
  assert.deepEqual([run.world.gates[0].sealed, run.world.walls[0].open, run.world.walls[0].since], [false, true, turned])
  assert.equal(run.count, 1, 'the gate was sealed on the way out')
  drive(run, 60)
  assert.ok(Math.abs(crowd.s[0] - (300 - 60 * 3 * tickLength)) < 1e-3, 'and the group walks from the tick after')

  // Once: what is shut again after the turn stays shut
  run.world.gates[0].sealed = true
  run.world.walls[0].open = false
  while (!run.result) drive(run, 1)
  assert.deepEqual([run.world.gates[0].sealed, run.world.walls[0].open, run.result.count], [true, false, 1])
})

await test('a gate a turn frees is there to be taken on the way back', () => {
  const run = start({ turn: { at: 100, to: 50, frees: { gates: [0] } }, gates: [add(5, 80, 0, 3)] })
  while (!run.result) drive(run, 1)
  assert.equal(run.result.count, 6)
  assert.ok(cuesOf(run, 'gate')[0].tick > run.world.turned)
})

await test('a blocker that is tied again stands at its full count only once every set piece it freed has acted and is armed again', () => {
  const tied = (again: boolean): Run =>
    start({
      verb: ramming({ chip: 1, until: 10 }),
      setPieces: [
        { kind: 'prop', id: 'tree' },
        { kind: 'prop', id: 'rock' },
      ],
      blockers: [beside(4, { frees: { setPieces: [0, 1] }, ...(again ? { again: true as const } : {}) })],
    })
  const run = tied(true)
  const state = run.world.blockers[0]
  const [tree, rock] = run.world.setPieces
  drive(run, 10)
  assert.deepEqual([state.count, state.broken, state.since], [0, true, 3])
  // Armed, as they have stood since the start: neither has acted since it broke
  drive(run, 5)
  assert.equal(state.broken, true)
  // Both acting
  for (const piece of [tree, rock]) {
    piece.stage = 'acting'
    piece.since = run.tick
  }
  drive(run, 5)
  assert.equal(state.broken, true)
  // One armed again, and the other still acting
  tree.stage = 'armed'
  tree.since = run.tick
  drive(run, 5)
  assert.equal(state.broken, true)
  // Both armed again
  rock.stage = 'armed'
  rock.since = run.tick
  const at = run.tick
  drive(run, 1)
  assert.deepEqual([state.count, state.broken, state.since], [4, false, at])
  drive(run, 30)
  assert.deepEqual([state.count, state.broken], [4, false], 'and it stands until it is broken again')
  assert.equal(cuesOf(run, 'break').length, 1)

  // One that is not to be tied again stays broken through the same
  const once = tied(false)
  drive(once, 10)
  for (const piece of once.world.setPieces) {
    piece.stage = 'armed'
    piece.since = once.tick
  }
  drive(once, 10)
  assert.deepEqual([once.world.blockers[0].count, once.world.blockers[0].broken], [0, true])
})

await test('the pilot goes through a blocker that frees more than it costs, and round one it cannot pay for', () => {
  const gates = [add(30, 80, -2, 3.6)]
  const play = (count: number, pilot: RunOptions['pilot'], more: Partial<Blocker> = {}): Result =>
    playThrough(level({ gates, blockers: [{ count, s: 60, x: -2, width: 3.6, frees: { gates: [0] }, ...more }] }), { seed: 1, kinds: tables, mass: 20, pilot })
  // Five for thirty
  assert.equal(play(5, true).count, 20 - 5 + 30)
  assert.equal(play(5, false).count, 20, 'a run that is not steered passes beside both')
  // Fifty would end a mass of twenty, whatever stands behind it
  assert.equal(play(50, true).count, 20)
  // And one that frees nothing is a cost alone
  const bare = playThrough(level({ blockers: [{ count: 5, s: 60, x: -2, width: 3.6 }] }), { seed: 1, kinds: tables, mass: 20, pilot: true })
  assert.equal(bare.count, 20)
  // A pilot that seeks the worst pays what it can
  assert.equal(play(5, 'worst', { frees: undefined }).count, 15)
})
