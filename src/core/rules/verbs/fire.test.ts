import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run, RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { fire } from './fire.ts'

type Cue = { kind: CueKind; s: number; x: number; amount: number; tick: number }

function start(more: Partial<Play>, options: Partial<RunOptions> = {}): Run {
  return createRun(levelWith({ gates: [], pickups: [], verb: { kind: 'fire' }, ...more }), { seed: 1, ...options })
}

// A run with its cues gathered as it goes, since a mass that fires queues more than the log keeps
function watched(run: Run): { cues: Cue[]; drive: (ticks: number, steer?: number) => void } {
  const cues: Cue[] = []
  let seen = 0
  const drive = (ticks: number, steer = 0): void => {
    for (let tick = 0; tick < ticks; tick++) {
      run.advance(tickLength, { steer, pace: 0 })
      seen = run.cues.read(seen, (kind, s, x, amount, at) => void cues.push({ kind, s, x, amount, tick: at }))
    }
  }
  return { cues, drive }
}

const total = (cues: readonly Cue[], ...kinds: CueKind[]): number => cues.reduce((sum, cue) => sum + (kinds.includes(cue.kind) ? cue.amount : 0), 0)
const only = (cues: readonly Cue[], kind: CueKind): Cue[] => cues.filter((cue) => cue.kind === kind)

// One unit that fires a shot of one every ten ticks, straight up the middle line
const lone = { tuning: { kinds: { verbs: { fire: { rate: 6 } } } } }

await test("the verb's numbers are its own, and the tuning gathers them", () => {
  assert.deepEqual(fire.tuning, { rate: 0.5, speed: 36, range: 30, pool: 180, volley: 3, front: 48, reach: 0.35 })
  assert.deepEqual(tuning.kinds.verbs.fire, fire.tuning)
})

await test('the mass fires by itself: what it fires in a second grows with its count, and each shot carries more as it grows', () => {
  const fired = (mass: number, ticks: number): Cue[] => {
    const run = start({}, { mass })
    const { cues, drive } = watched(run)
    drive(ticks)
    assert.equal(run.count, mass, 'firing costs the mass nothing')
    return only(cues, 'shot')
  }
  // Six fire three in a second: a shot of one every twenty ticks
  const few = fired(6, 610)
  assert.equal(few.length, 30)
  assert.ok(few.every((shot) => shot.amount === 1))
  assert.deepEqual(few.slice(0, 3).map((shot) => shot.tick), [19, 39, 59])
  // Six hundred fire three hundred in a second: five a tick, as the most shots a tick may hold
  const many = fired(600, 60)
  assert.equal(total(many, 'shot'), 300)
  assert.deepEqual(many.slice(0, 6).map((shot) => [shot.tick, shot.amount]), [[0, 2], [0, 2], [0, 1], [1, 2], [1, 2], [1, 1]])
  // And six thousand, fifty a tick, from no more shots
  const horde = fired(6000, 60)
  assert.equal(horde.length, many.length)
  assert.equal(total(horde, 'shot'), 3000)
  assert.deepEqual(horde.slice(0, 3).map((shot) => shot.amount), [17, 17, 16])
})

await test('the shots leave from every unit of the front in turn, whatever the number that stand in it', () => {
  // A shot leaves from where its unit stands, and with no gate and no loss in a tick the units stand there to its
  // end. A front that seven divides fires from every one of its units, as a front of eight or forty-eight does
  for (const mass of [7, 8, 14, 42, 48]) {
    const run = start({}, { mass })
    const units = run.world.units
    const fired = new Set<number>()
    let seen = 0
    for (let tick = 0; tick < 600; tick++) {
      run.advance(tickLength, { steer: 0, pace: 0 })
      seen = run.cues.read(seen, (kind, s, x) => {
        if (kind !== 'shot') return
        for (let row = 0; row < units.count; row++) {
          if (units.s[row] === s && units.x[row] === x) {
            fired.add(row)
            return
          }
        }
      })
    }
    assert.equal(fired.size, mass, `a mass of ${mass} fired from ${fired.size} of its units`)
  }
})

await test('shots fly towards the far end, each is spent on the first body it meets, and damage dealt is strength removed', () => {
  const run = start({ cast: { sentry: { kind: 'hold', strength: 7 }, scout: { kind: 'hold', strength: 1 } }, bodies: [{ cast: 'sentry', s: 60, x: 0, width: 0.1, count: 1, counted: true }, { cast: 'scout', s: 61, x: 0, width: 0.1, count: 1 }, { cast: 'scout', s: 62, x: 0, width: 0.1, count: 1 }] }, lone)
  const { cues, drive } = watched(run)
  const shots = run.world.shots
  let flights = 0
  for (let tick = 0; tick < 420; tick++) {
    drive(1)
    // What is left of the sentry is what the blows have not yet taken
    assert.equal(run.world.groups[0], 7 - total(cues.filter((cue) => cue.s === 60), 'hit', 'kill'))
    for (let row = 0; row < shots.count; row++) {
      if (shots.s[row] === shots.lastS[row]) continue
      assert.ok(Math.abs(shots.s[row] - shots.lastS[row] - 36 * tickLength) < 1e-4, 'a shot in flight covers its speed, towards the far end')
      assert.equal(shots.x[row], 0, 'and keeps the line it left on')
      flights += 1
    }
    // A shot that hits is gone: none flies on past a body that stands in its line
    const nearest = run.world.bodies.s.subarray(0, run.world.bodies.count).reduce((least, at) => Math.min(least, at), Infinity)
    for (let row = 0; row < shots.count; row++) assert.ok(shots.s[row] <= nearest + fire.tuning.reach + 1e-4, `a shot stands at ${shots.s[row]}, past the body at ${nearest}`)
  }
  assert.ok(flights > 100)
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.count, 1, 'they fell before the mass reached them')
  // The sentry of seven took seven shots of one, the last of which felled it; then the two behind it, nearer first
  const blows = cues.filter((cue) => cue.kind === 'hit' || cue.kind === 'kill')
  assert.deepEqual(blows.map((cue) => [cue.kind, cue.s, cue.amount]), [...Array.from({ length: 6 }, () => ['hit', 60, 1]), ['kill', 60, 1], ['kill', 61, 1], ['kill', 62, 1]])
  assert.equal(total(blows, 'hit', 'kill'), 7 + 2)
  assert.equal(only(cues, 'loss').length, 0)
})

await test('a shot that carries more than a body has takes only what it has', () => {
  const run = start({ cast: { scout: { kind: 'hold', strength: 2 } }, bodies: [{ cast: 'scout', s: 40, x: 0, width: 0.1, count: 1 }] }, { mass: 6000 })
  const { cues, drive } = watched(run)
  drive(120)
  assert.deepEqual(cues.filter((cue) => cue.kind === 'hit' || cue.kind === 'kill').map((cue) => [cue.kind, cue.amount]), [['kill', 2]])
})

await test("a shot is spent at the end of its arc: the level's own range, or the verb's, by the phase's reach", () => {
  // Where the mass's centre stands when its shots first reach a body that stands at 100 and outlasts them
  const reached = (more: Partial<Play>, options: Partial<RunOptions> = {}): { first: number; furthest: number } => {
    const run = start({ cast: { post: { kind: 'hold', strength: 1000 } }, bodies: [{ cast: 'post', s: 100, x: 0, width: 0.1, count: 1 }], ...more }, { ...lone, ...options, tuning: { ...lone.tuning, ...options.tuning } })
    const { cues, drive } = watched(run)
    let furthest = 0
    while (only(cues, 'hit').length === 0) {
      drive(1)
      const shots = run.world.shots
      for (let row = 0; row < shots.count; row++) furthest = Math.max(furthest, shots.s[row] - shots.state[row * 4])
    }
    return { first: run.world.centre.s, furthest }
  }
  // A shot is fired every ten ticks and takes a while to fly, so the first to land does so a little after the
  // mass is within the range
  const own = reached({})
  assert.ok(own.furthest < 30 && own.furthest > 28)
  assert.ok(own.first > 100 - 30 - 0.35 && own.first < 100 - 30 + 12, `with the verb's range the first shot lands with the centre at ${own.first}`)
  const short = reached({ verb: { kind: 'fire', arc: { range: 12 } } })
  assert.ok(short.furthest < 12 && short.furthest > 10)
  assert.ok(short.first > 100 - 12 - 0.35 && short.first < 100 - 12 + 6, `with an arc of twelve it lands with the centre at ${short.first}`)
  const doubled = reached({ verb: { kind: 'fire', arc: { range: 12 } } }, { tuning: { phases: { verb: { reach: 2 } } } })
  assert.ok(doubled.furthest < 24 && doubled.furthest > 22)
  assert.ok(doubled.first > 100 - 24 - 0.35 && doubled.first < 100 - 24 + 10, `at twice the reach it lands with the centre at ${doubled.first}`)
})

await test('an arc with no range is a fault', () => {
  assert.deepEqual(validateLevel(levelWith({ verb: { kind: 'fire', arc: { range: 0 } } })), ["The arc's range, 0, is not above 0."])
  assert.deepEqual(validateLevel(levelWith({ verb: { kind: 'fire', arc: { range: 8 } } })), [])
  assert.deepEqual(validateLevel(levelWith({ verb: { kind: 'fire' } })), [])
})

await test('the pool of shots never passes its cap, and what the mass owes while it is full is carried by the shots that follow', () => {
  const run = start({}, { mass: 600, tuning: { kinds: { verbs: { fire: { pool: 20 } } } } })
  const { cues, drive } = watched(run)
  let most = 0
  for (let tick = 0; tick < 600; tick++) {
    drive(1)
    most = Math.max(most, run.world.shots.count)
    assert.ok(run.world.shots.count <= 20, `${run.world.shots.count} shots in flight in tick ${tick}`)
  }
  assert.equal(most, 20)
  // Ten seconds at three hundred a second, less what is still owed, which is no more than a second's worth
  const fired = total(cues, 'shot')
  assert.ok(fired <= 3000 && fired >= 3000 - 301, `it fired ${fired}`)
  assert.ok(Math.max(...only(cues, 'shot').map((shot) => shot.amount)) > 50, 'a shot from a full pool carries what was kept for it')

  // With the pool at its own cap, the same mass has room for every shot, and no shot carries more than its share
  const open = start({}, { mass: 600 })
  const free = watched(open)
  let flying = 0
  for (let tick = 0; tick < 600; tick++) {
    free.drive(1)
    flying = Math.max(flying, open.world.shots.count)
  }
  assert.ok(flying <= fire.tuning.pool && flying > 100)
  assert.equal(Math.max(...only(free.cues, 'shot').map((shot) => shot.amount)), 2)

  // And a crowd of shots made smaller than the pool is the cap
  const small = start({}, { mass: 600, tuning: { capacity: { shots: 10 } } })
  for (let tick = 0; tick < 200; tick++) {
    small.advance(tickLength, { steer: 0, pace: 0 })
    assert.ok(small.world.shots.count <= 10)
  }
})

await test('after a turn the shots fly behind the mass, and a group freed past the turn follows it back into them', () => {
  const run = start(
    {
      turn: { at: 100, to: 20, frees: { bodies: [0] } },
      cast: { runner: { kind: 'seek', strength: 1, speed: 20 } },
      bodies: [{ cast: 'runner', s: 160, x: 0, width: 1.26, count: 8, held: true }],
    },
    { mass: 40 },
  )
  const { cues, drive } = watched(run)
  const shots = run.world.shots
  while (run.world.heading === 1) drive(1)
  const turned = run.world.turned
  assert.equal(run.world.bodies.count, 8)
  assert.ok(run.world.groups[1] === 160 && total(cues, 'hit', 'kill') === 0, 'held past the turn, out of range, the group stands whole')
  let behind = 0
  // Where the rearmost of the group stands
  const rearmost = (): number => run.world.bodies.s.subarray(0, run.world.bodies.count).reduce((most, s) => Math.max(most, s), -Infinity)
  let last = rearmost()
  while (!run.result) {
    const before = cues.length
    drive(1)
    // Every shot in flight still flies towards the far end, away from where the mass is now heading
    for (let row = 0; row < shots.count; row++) {
      if (shots.s[row] === shots.lastS[row]) continue
      assert.ok(shots.s[row] > shots.lastS[row])
      if (shots.s[row] > run.world.centre.s) behind += 1
    }
    // And what they hit is behind the mass
    for (const cue of cues.slice(before)) if (cue.kind === 'kill' || cue.kind === 'hit') assert.ok(cue.s > run.world.centre.s, `a body was hit at ${cue.s} with the centre at ${run.world.centre.s}`)
    if (run.world.bodies.count > 0) {
      assert.ok(rearmost() < last, 'the group comes on after the mass, tick by tick')
      last = rearmost()
    }
  }
  assert.ok(behind > 500)
  const kills = only(cues, 'kill')
  assert.equal(kills.length, 8, 'the eight ran into the shots')
  assert.ok(kills.every((kill) => kill.tick > turned))
  assert.equal(run.result.count, 40)
})

await test('shots stop at a blocker that rides, which counts down by what they carry and shields what is behind it', () => {
  const run = start(
    {
      cast: { post: { kind: 'hold', strength: 3 } },
      bodies: [{ cast: 'post', s: 45, x: 0, width: 0.1, count: 1, counted: true }],
      blockers: [{ count: 20, s: 8, x: 0, width: 8, rides: true }],
    },
    lone,
  )
  const { cues, drive } = watched(run)
  const state = run.world.blockers[0]
  while (!state.broken) {
    drive(1)
    assert.equal(state.s, run.world.centre.s + 8, 'it keeps its distance ahead of the mass')
    // Its count is what the shots have left of it, and nothing has passed it
    assert.equal(state.count, 20 - total(cues, 'hit'))
    assert.equal(run.world.groups[0], 3)
    for (let row = 0; row < run.world.shots.count; row++) assert.ok(run.world.shots.s[row] < state.s + 1e-3)
  }
  assert.ok(run.world.centre.s > 45 - 30, 'the body was in range for a while before the blocker broke')
  assert.deepEqual(only(cues, 'break').map((cue) => cue.amount), [20])
  assert.equal(only(cues, 'hit').length, 20)
  assert.equal(run.count, 1, 'the mass rode behind it and paid nothing')
  // Once it is broken the shots fly on, to the body
  drive(120)
  assert.equal(run.world.bodies.count, 0)
  assert.deepEqual(only(cues, 'kill').map((cue) => [cue.s, cue.amount]), [[45, 1]])
  assert.equal(run.count, 1)
})

await test('a standing blocker in the way of the shots counts down to nothing, breaks, and frees what it sealed before the mass is there', () => {
  const run = start({ gates: [{ kind: 'add', by: 5, s: 70, x: 0, width: 3 }], blockers: [{ count: 12, s: 60, x: 0, width: 3, frees: { gates: [0] } }] }, { mass: 10 })
  const { cues, drive } = watched(run)
  const state = run.world.blockers[0]
  while (!state.broken) {
    drive(1)
    assert.equal(state.count, 12 - total(cues, 'hit'), 'its count is what is left of it')
  }
  assert.ok(run.world.centre.s < 60 && run.world.centre.s > 30)
  assert.equal(run.count, 10)
  assert.deepEqual(only(cues, 'break').map((cue) => [cue.s, cue.amount]), [[60, 12]])
  drive(200)
  assert.equal(run.count, 15)
  assert.equal(only(cues, 'loss').length, 0)
})

await test('a shot reaches a blocker from its near side alone', () => {
  // Out along the right, beside a blocker on the left, and back along the left: the shots fly behind the mass,
  // and the blocker is in front of it
  const run = start({ turn: { at: 100, to: 20 }, blockers: [{ count: 4, s: 60, x: -2, width: 2 }] }, { mass: 40 })
  const { cues, drive } = watched(run)
  while (run.world.heading === 1) drive(1, 0.5)
  assert.equal(run.world.blockers[0].count, 4)
  while (run.world.centre.s > 61) drive(1, -0.5)
  assert.equal(run.world.blockers[0].count, 4, 'no shot has touched it on the way back')
  assert.equal(only(cues, 'hit').length, 0)
  while (!run.result) drive(1, -0.5)
  // So the mass comes to it, and pays
  assert.equal(run.result.count, 36)
  assert.equal(run.world.blockers[0].broken, true)
})

await test('on contact the mass trades one for one, and tells the pilot so', () => {
  const unarmed = { tuning: { kinds: { verbs: { fire: { rate: 0 } } } }, mass: 3 }
  const run = start({ cast: { scout: { kind: 'hold', strength: 1 } }, bodies: [{ cast: 'scout', s: 20, x: 0, width: 0.1, count: 2 }], blockers: [{ count: 9, s: 400, x: 0, width: 3 }] }, unarmed)
  assert.equal(fire.weigh?.(run.world, {}, { body: 0 }), -1)
  assert.equal(fire.weigh?.(run.world, {}, { blocker: 0 }), -3, 'no more than the mass has')
  assert.equal(fire.weigh?.(run.world, {}, {}), 0)
  const { cues, drive } = watched(run)
  drive(300)
  assert.equal(only(cues, 'shot').length, 0)
  assert.equal(run.count, 1)
  assert.equal(total(cues, 'loss'), 2)
})
