import assert from 'node:assert/strict'
import test from 'node:test'
import type { Behaviour } from '../behaviours/behaviour.ts'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Cast, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run, RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { noGroup } from '../world.ts'
import { bodies, hurt, isHeld, wake } from './bodies.ts'

// Behaviours and a verb made here, so that the phase is tested on its own and stays so however the registry's
// kinds are built. One body stands, one walks towards the strip's near end, and one makes for the mass
const stay: Behaviour = { built: true, tuning: {}, move() {} }
const walk: Behaviour<{ readonly speed: number }> = { built: true, tuning: {}, move: (world, body, spec, _numbers, context) => void (world.bodies.s[body] -= spec.speed * context.dt) }
const chase: Behaviour<{ readonly speed: number }> = {
  built: true,
  tuning: {},
  move(world, body, spec, _numbers, context) {
    const crowd = world.bodies
    const ds = world.centre.s - crowd.s[body]
    const dx = world.centre.x - crowd.x[body]
    const off = Math.hypot(ds, dx)
    if (off < 1e-6) return
    const run = Math.min(off, spec.speed * context.dt)
    crowd.s[body] += (ds / off) * run
    crowd.x[body] += (dx / off) * run
  },
}
// The verb hurts the body in the first row every tick, by what the level says, and notes what each blow took. It
// wakes the level's first group on the tick the level names, and notes on every tick whether that group is held
const dealt: number[] = []
const heldAt: boolean[] = []
const strike: Verb<{ readonly damage: number; readonly wake?: number }> = {
  built: true,
  tuning: {},
  act(world, spec, _numbers, context) {
    if (spec.wake === world.tick) {
      wake(world, context, 0)
      // A group the level does not hold is no one's to wake
      wake(world, context, 9)
    }
    heldAt.push(isHeld(world, context, 0))
    if (world.bodies.count > 0) dealt.push(hurt(world, context, 0, spec.damage))
  },
}
const tables: Kinds = { ...kinds, behaviours: { stay, walk, chase }, verbs: { strike } }

const cast = (kind: string, strength: number, more: object = {}): Cast<Specs> => ({ kind, strength, ...more })
const striking = (damage: number, more: object = {}): Specs['verb'] => ({ kind: 'strike', ...{ damage }, ...more })

function start(more: Partial<Play<Specs>>, options: Partial<RunOptions> = {}): Run {
  dealt.length = 0
  heldAt.length = 0
  return createRun(levelWith({ gates: [], pickups: [], ...more }), { seed: 1, kinds: tables, ...options })
}

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run, ...only: CueKind[]): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => void (only.length === 0 || only.includes(kind) ? all.push({ kind, s, x, amount, tick }) : 0))
  return all
}

// What a group's bodies add up to as they stand: their strength, and the middle of where they are
function living(run: Run, group: number): { strength: number; bodies: number; s: number; x: number } {
  const crowd = run.world.bodies
  const sum = { strength: 0, bodies: 0, s: 0, x: 0 }
  for (let row = 0; row < crowd.count; row++) {
    if (crowd.group[row] !== group) continue
    sum.strength += crowd.strength[row]
    sum.bodies += 1
    sum.s += crowd.s[row]
    sum.x += crowd.x[row]
  }
  if (sum.bodies > 0) {
    sum.s /= sum.bodies
    sum.x /= sum.bodies
  }
  return sum
}

const near = (a: number, b: number, by = 1e-3): boolean => Math.abs(a - b) <= by

await test("the phase's numbers are its own, and the tuning gathers them", () => {
  assert.deepEqual(bodies.tuning, { spacing: 0.42, push: 0.5, margin: 0.2, leak: 1, line: 3 })
  assert.deepEqual(tuning.phases.bodies, bodies.tuning)
})

await test('damage dealt is strength removed: a blow takes no more than a body has, and each queues what it took', () => {
  const run = start({ verb: striking(2), cast: { guard: cast('stay', 5) }, bodies: [{ cast: 'guard', s: 200, x: 1, width: 0.1, count: 1, counted: true }] })
  assert.deepEqual([...run.world.groups], [5, 200, 1])
  drive(run, 1)
  assert.equal(run.world.bodies.strength[0], 3)
  assert.equal(run.world.bodies.state[3], 0, 'the tick it was hit is kept with it')
  assert.equal(run.world.groups[0], 3)
  drive(run, 5)
  assert.deepEqual(dealt, [2, 2, 1], 'the last blow took what was left, and there was nothing after it to hurt')
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.world.groups[0], 0)
  const cues = cuesOf(run)
  assert.deepEqual(cues.map((cue) => [cue.kind, cue.s, cue.x, cue.amount, cue.tick]), [['hit', 200, 1, 2, 0], ['hit', 200, 1, 2, 1], ['kill', 200, 1, 1, 2]])
  assert.equal(cues.reduce((sum, cue) => sum + cue.amount, 0), 5)
  assert.equal(run.count, 1, 'and none of it is the mass\'s to pay')
})

await test('a blow of nothing takes nothing and queues nothing', () => {
  const run = start({ verb: striking(0), cast: { guard: cast('stay', 5) }, bodies: [{ cast: 'guard', s: 200, x: 0, width: 0.1, count: 1 }] })
  drive(run, 10)
  assert.deepEqual(dealt, Array.from({ length: 10 }, () => 0))
  assert.equal(run.world.bodies.strength[0], 5)
  assert.deepEqual(cuesOf(run), [])
})

await test("a counted group's number is the strength of its living bodies, and its place is their middle", () => {
  const run = start({
    verb: striking(3),
    cast: { guard: cast('stay', 2), walker: cast('walk', 1, { speed: 3 }) },
    bodies: [
      { cast: 'guard', s: 100, x: 1, width: 0.84, count: 6, counted: true },
      { cast: 'walker', s: 150, x: -2, width: 0.42, count: 4, counted: true },
    ],
  })
  assert.deepEqual([...run.world.groups], [12, 100, 1, 4, 150, -2], 'as the level is laid')
  const last = [living(run, 0), living(run, 1)]
  for (let tick = 0; tick < 12; tick++) {
    drive(run, 1)
    for (const group of [0, 1]) {
      const now = living(run, group)
      const [strength, s, x] = run.world.groups.subarray(group * 3, group * 3 + 3)
      assert.equal(strength, now.strength, `group ${group} after ${tick + 1} ticks`)
      // A group with none left keeps the place it last had
      const place = now.bodies > 0 ? now : last[group]
      assert.ok(near(s, place.s) && near(x, place.x), `group ${group} stands at ${s}, ${x} after ${tick + 1} ticks, and its bodies about ${place.s}, ${place.x}`)
      if (now.bodies > 0) last[group] = now
    }
  }
  // A blow of three kills a body of either cast, one a tick, so the ten are gone, and what they had is what was dealt
  assert.equal(run.world.bodies.count, 0)
  assert.deepEqual([run.world.groups[0], run.world.groups[3]], [0, 0])
  assert.equal(dealt.reduce((sum, blow) => sum + blow, 0), 6 * 2 + 4)
  assert.ok(near(run.world.groups[4], 150 - 3 * tickLength * 8, 0.2), 'the walkers had walked on before the last of them fell')
})

await test('a held group stands until it is woken, and then takes up the behaviour of its cast', () => {
  const run = start({
    verb: striking(0, { wake: 30 }),
    cast: { walker: cast('walk', 1, { speed: 3 }) },
    bodies: [
      { cast: 'walker', s: 150, x: 0, width: 0.84, count: 3, held: true },
      { cast: 'walker', s: 300, x: 0, width: 0.1, count: 1 },
    ],
  })
  const crowd = run.world.bodies
  drive(run, 30)
  assert.deepEqual([...crowd.s.subarray(0, 3)], [150, 150, 150], 'thirty ticks on it stands where it was laid')
  assert.ok(near(crowd.s[3], 300 - 30 * 3 * tickLength), 'while a group that is free walks')
  assert.ok(heldAt.every((held) => held))
  drive(run, 1)
  assert.equal(heldAt.at(-1), false)
  assert.ok(near(crowd.s[0], 150 - 3 * tickLength, 1e-4), 'woken, it walks from the same tick')
  drive(run, 59)
  assert.ok(near(crowd.s[0], 150 - 60 * 3 * tickLength))
  assert.ok(near(run.world.groups[1], 150 - 60 * 3 * tickLength), "and its tally's place goes with it")
})

await test('two bodies nearer than the spacing are pushed apart until they stand it apart, and those that do are left', () => {
  const apart = (run: Run, a: number, b: number): number => Math.hypot(run.world.bodies.s[a] - run.world.bodies.s[b], run.world.bodies.x[a] - run.world.bodies.x[b])
  const one = (s: number, x: number): Play<Specs>['bodies'] => [{ cast: 'guard', s, x, width: 0.1, count: 1 }]
  const run = start({ cast: { guard: cast('stay', 1) }, bodies: [...(one(100, 1) ?? []), ...(one(100.1, 1) ?? []), ...(one(200, -1) ?? []), ...(one(200, -1) ?? []), { cast: 'guard', s: 300, x: 0, width: 1.26, count: 8 }] })
  const crowd = run.world.bodies
  const laid = [...crowd.s.subarray(4, 12), ...crowd.x.subarray(4, 12)]
  drive(run, 1)
  // The first push makes good the phase's share of the overlap, for each of the two in turn
  assert.ok(apart(run, 0, 1) > 0.1 + 0.32 * 0.5 && apart(run, 0, 1) < 0.42, `after a tick they stand ${apart(run, 0, 1)} apart`)
  drive(run, 40)
  assert.ok(near(apart(run, 0, 1), 0.42), `they come to stand ${apart(run, 0, 1)} apart`)
  assert.ok(near(crowd.x[0], 1) && near(crowd.x[1], 1), 'pushed along the line between them')
  assert.ok(crowd.s[0] < 100 && crowd.s[1] > 100.1)
  // Two on one spot have no line between them, and part across the strip
  assert.ok(near(apart(run, 2, 3), 0.42), `the two on one spot come to stand ${apart(run, 2, 3)} apart`)
  assert.ok(near(crowd.s[2], 200) && near(crowd.s[3], 200))
  // And a group laid the spacing apart stands as it was laid
  assert.ok([...crowd.s.subarray(4, 12), ...crowd.x.subarray(4, 12)].every((value, at) => near(value, laid[at], 1e-5)))
})

await test('a crowd that makes for one place packs about it, where with no spacing to keep it would stand on one spot', (t) => {
  const crowded = (spacing?: number): { nearest: number; widest: number } => {
    const run = start(
      { cast: { hound: cast('chase', 1, { speed: 12 }) }, bodies: [{ cast: 'hound', s: 40, x: 0, width: 2, count: 30 }] },
      spacing === undefined ? {} : { tuning: { phases: { bodies: { spacing } } } },
    )
    drive(run, 900)
    const crowd = run.world.bodies
    assert.equal(crowd.count, 30)
    let nearest = Infinity
    let widest = 0
    for (let a = 0; a < crowd.count; a++) {
      widest = Math.max(widest, Math.hypot(crowd.s[a] - run.world.centre.s, crowd.x[a] - run.world.centre.x))
      for (let b = a + 1; b < crowd.count; b++) nearest = Math.min(nearest, Math.hypot(crowd.s[a] - crowd.s[b], crowd.x[a] - crowd.x[b]))
    }
    return { nearest, widest }
  }
  // Thirty that run a little faster than the mass all reach its centre
  const heap = crowded(0)
  assert.ok(heap.widest < 1e-3, `with no spacing they stand ${heap.widest} from the centre at the most`)
  const packed = crowded()
  t.diagnostic(`thirty that make for the centre: the nearest two stand ${packed.nearest.toFixed(3)} apart, and the furthest ${packed.widest.toFixed(3)} from it`)
  // What draws them in is set against the push, so they stand somewhat nearer than the spacing, and about the centre
  assert.ok(packed.nearest > 0.42 / 2, `the nearest two stand ${packed.nearest} apart`)
  assert.ok(packed.widest > 0.8 && packed.widest < 3, `the furthest stands ${packed.widest} from the centre`)
})

await test('no body crosses a shut wall: a crowd that makes for the mass presses on the wall and flows round its end', () => {
  const wall = { s: [100, 200] as const, x: 0 }
  const run = start({
    strip: { length: 500, width: 8, walls: [wall] },
    cast: { hound: cast('chase', 1, { speed: 6 }) },
    bodies: [{ cast: 'hound', s: 150, x: 2, width: 1.6, count: 40 }],
  })
  const crowd = run.world.bodies
  const margin = tuning.phases.bodies.margin
  let pressed = 0
  // The mass runs up the wall's left side, and the forty start on its right
  while (run.world.centre.s < 320) {
    drive(run, 1, -0.5)
    assert.equal(crowd.count, 40)
    for (let row = 0; row < crowd.count; row++) {
      const beside = crowd.s[row] >= wall.s[0] && crowd.s[row] <= wall.s[1]
      if (!beside) continue
      assert.ok(Math.abs(crowd.x[row] - wall.x) >= margin - 1e-4, `body ${row} stands in the wall, at ${crowd.x[row]}, in tick ${run.tick}`)
      const wasBeside = crowd.lastS[row] >= wall.s[0] && crowd.lastS[row] <= wall.s[1]
      if (wasBeside) assert.equal(crowd.x[row] >= wall.x, crowd.lastX[row] >= wall.x, `body ${row} changed sides beside the wall in tick ${run.tick}`)
      if (run.world.centre.x < wall.x && crowd.x[row] > wall.x && crowd.x[row] < wall.x + margin + 1e-3) pressed += 1
    }
  }
  assert.ok(pressed > 100, `bodies stood against the wall, with the mass on its far side, ${pressed} times`)
  // Every one of them came to the mass's side in the end, and none of them through the wall
  let followed = 0
  for (let row = 0; row < crowd.count; row++) if (crowd.x[row] < wall.x) followed += 1
  assert.equal(followed, 40)
})

await test('a body keeps to the strip, however it is pushed', () => {
  // Sixty laid across the strip's whole width and more, which their own crowding pushes outwards
  const run = start({ cast: { hound: cast('chase', 1, { speed: 20 }) }, bodies: [{ cast: 'hound', s: 30, x: 0, width: 7.9, count: 60 }] })
  const edge = 4 - tuning.phases.bodies.margin
  for (let tick = 0; tick < 300; tick++) {
    drive(run, 1, 1)
    for (let row = 0; row < run.world.bodies.count; row++) assert.ok(Math.abs(run.world.bodies.x[row]) <= edge + 1e-5)
  }
})

await test('in a stand, a body that gets past the mass costs its strength, once, as one loss', () => {
  const past = (more: Partial<Play<Specs>>, options: Partial<RunOptions> = {}): Run => {
    const run = start({ cast: { walker: cast('walk', 3, { speed: 6 }) }, bodies: [{ cast: 'walker', s: 30, x: 3, width: 0.1, count: 1, counted: true }], ...more }, { mass: 10, ...options })
    drive(run, 300)
    return run
  }
  const stand = past({ stand: true })
  assert.equal(stand.count, 7)
  assert.equal(stand.world.bodies.count, 0, 'and it is gone')
  assert.equal(stand.world.groups[0], 0)
  const losses = cuesOf(stand, 'loss')
  assert.equal(losses.length, 1)
  assert.equal(losses[0].amount, 3)
  // It was gone the phase's line behind the mass's rearmost unit, which the walk and the advance put about here
  assert.ok(near(losses[0].x, 3) && losses[0].s > 15 && losses[0].s < 22, `it was lost at ${losses[0].s}`)
  assert.equal(stand.world.units.count, 7, 'the units follow the count')
  drive(stand, 300)
  assert.equal(stand.count, 7)
  assert.equal(cuesOf(stand, 'loss').length, 1)

  // The leak is the phase's number, a factor on that strength
  assert.equal(past({ stand: true }, { tuning: { phases: { bodies: { leak: 2 } } } }).count, 4)

  // Outside a stand a body that gets past costs nothing: it walks on, and is gone off the strip's near end
  const course = past({})
  assert.equal(course.count, 10)
  assert.equal(course.world.bodies.count, 1, 'thirty units on it has still to reach the end')
  drive(course, 120)
  assert.equal(course.world.bodies.count, 0)
  assert.deepEqual(cuesOf(course), [])
})

await test('a body of no group is moved and packed as any other, and counted in no tally', () => {
  const run = start({ cast: { walker: cast('walk', 1, { speed: 3 }) }, bodies: [{ cast: 'walker', s: 100, x: 0, width: 0.1, count: 1 }] })
  run.world.bodies.group[0] = noGroup
  drive(run, 60)
  assert.ok(near(run.world.bodies.s[0], 97))
  assert.equal(run.world.groups[0], 0)
})
