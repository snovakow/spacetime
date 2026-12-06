import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from './clock.ts'
import { fixtureLevel, levelWith } from './fixture.ts'
import type { JourneyRule } from './journeyRules/journeyRule.ts'
import { stub } from './kind.ts'
import type { Play, Specs } from './level.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import type { Result, Run, RunOptions } from './run.ts'
import { createRun, playThrough } from './run.ts'
import { phaseTable } from './step.ts'
import { tuning } from './tuning.ts'
import type { Verb } from './verbs/verb.ts'
import type { World } from './world.ts'

const open = levelWith({ gates: [], pickups: [] })

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

// All of a world that a run changes, to tell two runs apart by
const state = (world: World): unknown => structuredClone({ ...world, boss: world.boss })

await test('one seed gives the same result twice, and the same world at every step of the way', () => {
  for (const pilot of [true, false, 'worst'] as const) {
    assert.deepEqual(playThrough(fixtureLevel, { seed: 3, pilot }), playThrough(fixtureLevel, { seed: 3, pilot }))
  }
  const a = createRun(fixtureLevel, { seed: 3, pilot: true })
  const b = createRun(fixtureLevel, { seed: 3, pilot: true })
  for (let tick = 0; tick < 3200; tick++) {
    a.advance(tickLength, { steer: 0, pace: 0 })
    b.advance(tickLength, { steer: 0, pace: 0 })
    if (tick % 400 === 0 || tick > 3190) assert.deepEqual(state(a.world), state(b.world), `tick ${tick}`)
  }
  assert.deepEqual(a.result, b.result)
  const cues = (run: Run): unknown[] => {
    const all: unknown[] = []
    run.cues.read(0, (...cue) => all.push(cue))
    return all
  }
  assert.deepEqual(cues(a), cues(b))
})

await test('the same played time is the same number of ticks, and the same play, at 30, 60 and 120 frames a second', (t) => {
  const played = [30, 60, 120].map((rate) => {
    const run = createRun(fixtureLevel, { seed: 1, pilot: true })
    let ticks = 0
    // Thirty seconds of play, in frames of this length
    for (let frame = 0; frame < rate * 30; frame++) ticks += run.advance(1 / rate, { steer: 0, pace: 0 })
    assert.equal(ticks, run.tick)
    t.diagnostic(`30 seconds played at ${rate} frames a second: ${run.tick} ticks, a count of ${run.count}, the centre at ${run.world.centre.s.toFixed(3)}, ${run.world.centre.x.toFixed(3)}`)
    return run
  })
  assert.deepEqual(played.map((run) => run.tick), [1800, 1800, 1800])
  assert.deepEqual(state(played[0].world), state(played[1].world))
  assert.deepEqual(state(played[2].world), state(played[1].world))

  // And a whole level, played to its end at each
  const results = [30, 60, 120].map((rate) => {
    const run = createRun(fixtureLevel, { seed: 1, pilot: true })
    while (!run.result) run.advance(1 / rate, { steer: 0, pace: 0 })
    t.diagnostic(`the fixture played to its end at ${rate} frames a second: ${run.result.ticks} ticks, a count of ${run.result.count}, ${run.result.stars} stars`)
    return run.result
  })
  assert.deepEqual(results[0], results[1])
  assert.deepEqual(results[2], results[1])
})

await test('a run moves only by whole ticks, a few at the most, and shows how far past the last it is', () => {
  const run = createRun(open, { seed: 1 })
  assert.equal(run.tick, 0)
  assert.equal(run.alpha, 0)
  assert.equal(run.advance(tickLength / 4, { steer: 0, pace: 0 }), 0)
  assert.equal(run.tick, 0)
  assert.equal(run.world.centre.s, 0)
  assert.equal(run.alpha, 0.25)
  assert.equal(run.advance(tickLength, { steer: 0, pace: 0 }), 1)
  assert.ok(Math.abs(run.alpha - 0.25) < 1e-9)
  // A frame that ran long is caught up over the tuning's few ticks, and the rest is dropped
  assert.equal(tuning.maxSteps, 5)
  assert.equal(run.advance(2, { steer: 0, pace: 0 }), 5)
  assert.equal(run.tick, 6)
  assert.equal(run.alpha, 0)
  const two = createRun(open, { seed: 1, tuning: { maxSteps: 2 } })
  assert.equal(two.advance(2, { steer: 0, pace: 0 }), 2)
})

await test('a run reads the intent it is handed in every tick, and leaves it as it was', () => {
  const run = createRun(open, { seed: 1 })
  const intent = { steer: 1, pace: 0.5 }
  run.advance(tickLength * 3, intent)
  assert.ok(Math.abs(run.world.centre.x - 0.6) < 1e-9)
  assert.deepEqual(intent, { steer: 1, pace: 0.5 })
  intent.steer = -1
  run.advance(tickLength, intent)
  assert.ok(Math.abs(run.world.centre.x - 0.4) < 1e-9)
})

await test('a run shows its count, its pace and its progress along the course', () => {
  const run = createRun(fixtureLevel, { seed: 1, pilot: true })
  assert.deepEqual([run.seed, run.level, run.count, run.pace, run.progress, run.result], [1, fixtureLevel, 1, 1, 0, null])
  drive(run, 1500)
  assert.ok(Math.abs(run.progress - 0.5) < 1e-6)
  assert.equal(run.count, run.world.count)
  assert.ok(run.count > 20)
  drive(run, 1600)
  assert.equal(run.progress, 1)
  assert.equal(run.tick, 3100, 'the tick goes on after the result')
  assert.equal(run.result?.count, 210)
})

await test('a run may be started at a count, and with a sight', () => {
  const run = createRun(open, { seed: 1, mass: 40, sight: 25 })
  assert.equal(run.count, 40)
  assert.equal(run.world.units.count, 40)
  assert.equal(run.world.sight, 25)
  assert.ok([...run.world.units.s.subarray(0, 40)].every((s) => s === 0), 'the mass starts at the near end')
  assert.equal(createRun(open, { seed: 1 }).world.sight, Infinity)
  assert.equal(createRun(open, { seed: 1, mass: 0 }).count, 1, 'a run starts with one at the least')
  assert.equal(createRun(open, { seed: 1, mass: 12.7 }).count, 12)
})

await test("the numbers a run holds are the core's, then the game's, then the level's, and its own to change", () => {
  const level = levelWith({ gates: [], pickups: [], tuning: { capacity: { units: 50 }, phases: { steer: { rate: 3 } } } })
  const run = createRun(level, { seed: 1, tuning: { capacity: { units: 80, shots: 9 }, phases: { steer: { rate: 6 } } } })
  assert.deepEqual([run.world.units.capacity, run.world.shots.capacity, run.world.bodies.capacity], [50, 9, tuning.capacity.bodies])
  run.advance(tickLength, { steer: 1, pace: 0 })
  assert.ok(Math.abs(run.world.centre.x - 0.05) < 1e-9)
  assert.equal(tuning.phases.steer.rate, 12, "the core's own numbers are left as they are")
})

await test("a run calls each of its journey's rules: as it begins, in each tick, for what it shows, offers and carries on", () => {
  const said: string[] = []
  // A rule made here, which carries a number, starts the run at it, and adds one each time a level is finished
  const counting: JourneyRule<{ readonly head: number }, { most: number }> = {
    built: true,
    tuning: { most: 9 },
    fresh: () => ({ head: 2 }),
    parse: (saved) => ({ head: typeof saved === 'number' ? saved : 2 }),
    begin(world, carried, numbers, context) {
      said.push(`begin with ${carried.head}, at most ${numbers.most}, for ${context.level.id}`)
      world.count = Math.min(carried.head, numbers.most)
    },
    step: (world) => void (world.tick === 0 ? said.push('step') : 0),
    shows: (carried, naming, world) => [{ id: 'head', name: naming.name('head', 'Head start'), line: `${carried.head} carried, ${world?.count} now` }],
    offer: (_world, result, context) => (result.finished ? [{ id: 'more', name: context.name('more', 'More') }] : []),
    end: (carried, _world, result, chosen, numbers) => ({ head: Math.min(numbers.most, carried.head + (result.finished && chosen === 'more' ? 1 : 0)) }),
  }
  const tables: Kinds = { ...kinds, journeyRules: { fuse: counting, lineage: stub, pace: { built: true, tuning: {}, fresh: () => 'kept', parse: (saved) => saved } } }
  const options: RunOptions = { seed: 1, kinds: tables, rules: ['fuse', 'lineage', 'pace'], words: { head: 'A head start' } }

  // A new journey carries what the rule says a new one does
  const first = createRun(open, options)
  assert.deepEqual(said, ['begin with 2, at most 9, for fixture'])
  assert.equal(first.count, 2)
  assert.equal(first.world.units.count, 2, 'the mass is drawn at the count the rule began it with')
  assert.deepEqual(first.shows(), [{ id: 'head', name: 'A head start', line: '2 carried, 2 now' }])
  assert.deepEqual(first.offer(), [], 'nothing is offered before the result')
  assert.deepEqual(first.carry('more'), { fuse: { head: 2 }, pace: 'kept' }, 'and what was carried in is carried on unchanged')
  drive(first, 1)
  assert.deepEqual(said, ['begin with 2, at most 9, for fixture', 'step'])
  while (!first.result) drive(first, 1)
  assert.deepEqual(first.offer(), [{ id: 'more', name: 'More' }])
  assert.deepEqual(first.carry('more'), { fuse: { head: 3 }, pace: 'kept' })
  assert.deepEqual(first.carry(null), { fuse: { head: 2 }, pace: 'kept' })

  // What a level carried on is made whole and brought to the next, with a rule's numbers as the run holds them
  said.length = 0
  const next = createRun(open, { ...options, carried: { fuse: 30, pace: 'saved' }, tuning: { kinds: { journeyRules: {} } } })
  assert.deepEqual(said, ['begin with 30, at most 9, for fixture'])
  assert.equal(next.count, 9)
  assert.deepEqual(next.carry(null), { fuse: { head: 30 }, pace: 'saved' })
  assert.equal(createRun(open, { ...options, mass: 4 }).count, 4, 'a count the run is started at stands over a rule\'s')

  // A journey with no rules shows, offers and carries nothing
  const bare = createRun(open, { seed: 1 })
  assert.deepEqual([bare.shows(), bare.offer(), bare.carry(null)], [[], [], {}])
})

await test("a run lays the level's pickups and bodies into the world, with no more bodies than its cap", () => {
  // A behaviour made here, so that the level may place bodies whatever the registry has built
  const tables: Kinds = { ...kinds, behaviours: { stand: { built: true, tuning: {}, move() {} } } }
  const level = levelWith({
    gates: [],
    pickups: [{ s: [10, 30], x: 2, every: 5, value: 3, type: 1 }],
    cast: { guard: { kind: 'stand', strength: 2 }, brute: { kind: 'stand', strength: 9 } },
    bodies: [
      { cast: 'brute', s: 100, x: 1, width: 2, count: 30 },
      { cast: 'guard', s: 200, x: -1, width: 4, count: 10, counted: true },
    ],
  })
  const run = createRun(level, { seed: 1, kinds: tables })
  const { bodies, pickups, groups } = run.world
  assert.equal(pickups.count, 5)
  assert.deepEqual([...pickups.s.subarray(0, 5)], [10, 15, 20, 25, 30])
  assert.ok([...pickups.x.subarray(0, 5)].every((x) => x === 2))
  assert.deepEqual([[...pickups.strength.subarray(0, 5)], [...pickups.type.subarray(0, 5)]], [[3, 3, 3, 3, 3], [1, 1, 1, 1, 1]])

  assert.equal(bodies.count, 40)
  // Each body has its group, its place in the cast as its type, and its strength
  assert.deepEqual([...new Set(bodies.group.subarray(0, 30))], [0])
  assert.deepEqual([...new Set(bodies.group.subarray(30, 40))], [1])
  assert.deepEqual([...new Set(bodies.type.subarray(0, 30))], [1])
  assert.deepEqual([...new Set(bodies.type.subarray(30, 40))], [0])
  assert.deepEqual([...new Set(bodies.strength.subarray(0, 40))], [9, 2])
  // A group stands about its place, inside its width, with no two bodies in one spot
  const first = Array.from({ length: 30 }, (_, row) => ({ s: bodies.s[row], x: bodies.x[row] }))
  assert.ok(first.every((body) => Math.abs(body.x - 1) <= 1 + 1e-6))
  assert.ok(Math.abs(first.reduce((sum, body) => sum + body.s, 0) / 30 - 100) < 0.3)
  assert.ok(Math.abs(first.reduce((sum, body) => sum + body.x, 0) / 30 - 1) < 1e-6)
  assert.equal(new Set(first.map((body) => `${body.s} ${body.x}`)).size, 30)
  // And its tally: the strength standing, and where
  assert.deepEqual([...groups], [270, 100, 1, 20, 200, -1])

  // With a cap, every group is thinned alike
  const capped = createRun(level, { seed: 1, kinds: tables, bodyCap: 20 })
  assert.equal(capped.world.bodies.count, 20)
  assert.equal(capped.world.bodies.group.subarray(0, 20).filter((group) => group === 0).length, 15)
  assert.deepEqual([...capped.world.groups], [135, 100, 1, 10, 200, -1])
  // And the crowd's own room is a cap as well
  assert.equal(createRun(level, { seed: 1, kinds: tables, tuning: { capacity: { bodies: 8 } } }).world.bodies.count, 8)
  assert.equal(createRun(level, { seed: 1, kinds: tables, bodyCap: 0 }).world.bodies.count, 0)
})

await test('a level with a fault is not played', () => {
  assert.throws(() => createRun(levelWith({ speed: 0 }), { seed: 1 }), /^Error: The level 'fixture' cannot be played\. The level's speed, 0, is not above 0\.$/)
  // A level that names a kind not built yet, over tables made here, in which the fixture's dividing gate is one
  const tables: Kinds = { ...kinds, gates: { ...kinds.gates, divide: stub } }
  assert.throws(() => playThrough(fixtureLevel, { seed: 1, kinds: tables }), /Gate 5 names 'divide', which is not built yet\. Gate 9 names 'divide', which is not built yet\.$/)
  assert.doesNotThrow(() => createRun(fixtureLevel, { seed: 1 }))
})

await test('a level played through is played by the pilot unless the options say otherwise', () => {
  const results: Result[] = [playThrough(fixtureLevel, { seed: 1 }), playThrough(fixtureLevel, { seed: 1, pilot: true }), playThrough(fixtureLevel, { seed: 1, pilot: false })]
  assert.deepEqual(results[0], results[1])
  assert.deepEqual(results.map((result) => result.count), [210, 210, 9])
})

await test("a run has each phase and its level's verb make what they keep once, as it is made, and never in a step", () => {
  const said: string[] = []
  // A verb made here, which says when it is asked to make what it keeps, and when to act in the first two ticks
  const noting: Verb<{ readonly reach: number }, { most: number }> = {
    built: true,
    tuning: { most: 7 },
    begin: (world, spec, numbers, context) => void said.push(`begin at tick ${world.tick} with ${world.units.count} units, reach ${spec.reach}, at most ${numbers.most}, for ${context.level.id}`),
    act: (world) => void (world.tick < 2 ? said.push(`act at tick ${world.tick}`) : 0),
  }
  // And one that keeps nothing, which is asked for nothing
  const tables: Kinds = { ...kinds, verbs: { noting, plain: { built: true, tuning: {}, act: (world) => void (world.tick === 0 ? said.push('plain acts') : 0) } } }
  const naming = (kind: string, more: object = {}): Partial<Play<Specs>> => ({ gates: [], pickups: [], verb: { kind, ...more } })

  // The bodies' phase keeps a world's groups and cast: its own maker is counted here, and put back
  const phase = phaseTable.bodies
  const own: unknown = Reflect.get(phase, 'begin')
  let begun = 0
  phase.begin = (world, context) => {
    begun += 1
    assert.equal(world.tick, 0)
    if (typeof own === 'function') Reflect.apply(own, phase, [world, context])
  }
  try {
    // The verb is asked once, with the world laid, the mass drawn up, and the level's own data and numbers
    const run = createRun(levelWith(naming('noting', { reach: 3 })), { seed: 1, kinds: tables, mass: 5 })
    assert.deepEqual(said, ['begin at tick 0 with 5 units, reach 3, at most 7, for fixture'])
    assert.equal(begun, 1)
    drive(run, 90)
    assert.deepEqual(said, ['begin at tick 0 with 5 units, reach 3, at most 7, for fixture', 'act at tick 0', 'act at tick 1'])
    assert.equal(begun, 1, 'no step asks a phase again')

    // Each run asks for its own world
    said.length = 0
    createRun(levelWith(naming('noting', { reach: 1 })), { seed: 2, kinds: tables })
    assert.deepEqual(said, ['begin at tick 0 with 1 units, reach 1, at most 7, for fixture'])
    assert.equal(begun, 2)

    // A verb with nothing to make is left as it is, and so is a level with no verb
    said.length = 0
    drive(createRun(levelWith(naming('plain')), { seed: 1, kinds: tables }), 2)
    drive(createRun(open, { seed: 1, kinds: tables }), 2)
    assert.deepEqual(said, ['plain acts'])
    assert.equal(begun, 4)
  } finally {
    Reflect.set(phase, 'begin', own)
  }
})

// Every typed array made and every entry put in a WeakMap while some work runs, counted. What a phase or a kind
// keeps of a world is one or the other, so a tick that makes neither has made none of it
const arrays = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array'] as const

function made(work: () => void): { arrays: number; kept: number } {
  const count = { arrays: 0, kept: 0 }
  const own = arrays.map((name) => globalThis[name])
  const set: unknown = Reflect.get(WeakMap.prototype, 'set')
  arrays.forEach((name, place) => {
    const counted = new Proxy(own[place], {
      construct(target, given: unknown[]) {
        count.arrays += 1
        return Reflect.construct(target, given)
      },
    })
    Reflect.set(globalThis, name, counted)
  })
  function counting(this: WeakMap<WeakKey, unknown>, key: WeakKey, value: unknown): WeakMap<WeakKey, unknown> {
    count.kept += 1
    if (typeof set === 'function') Reflect.apply(set, this, [key, value])
    return this
  }
  Reflect.set(WeakMap.prototype, 'set', counting)
  try {
    work()
  } finally {
    arrays.forEach((name, place) => Reflect.set(globalThis, name, own[place]))
    Reflect.set(WeakMap.prototype, 'set', set)
  }
  return count
}

await test('the first tick of a run makes nothing that a phase or a verb keeps of its world', () => {
  // Bodies that stand in the mass's way, and a mass that fires from its first tick, so that the tick asks after
  // all that the bodies' phase, the fire verb and the two grids keep
  const level = levelWith({
    gates: [],
    pickups: [],
    verb: { kind: 'fire' },
    cast: { guard: { kind: 'hold', strength: 2 } },
    bodies: [{ cast: 'guard', s: 6, x: 0, width: 4, count: 30 }],
  })
  for (const pilot of [false, true]) {
    // The making is seen where it now happens, as the run is made: the bodies' and the verb's own, and a grid
    // for the units and one for the bodies
    const runs: Run[] = []
    const making = made(() => void runs.push(createRun(level, { seed: 1, mass: 600, pilot })))
    const run = runs[0]
    assert.ok(making.arrays > 0)
    assert.ok(making.kept >= 4, `${making.kept} kept as the run is made`)

    assert.deepEqual(made(() => drive(run, 1)), { arrays: 0, kept: 0 })
    assert.ok(run.world.shots.count > 0, 'the mass fired in its first tick')
    assert.equal(run.world.bodies.count, 30)
    // Nor do the ticks in which its shots fly, the bodies are hit and the mass meets them
    assert.deepEqual(made(() => drive(run, 60)), { arrays: 0, kept: 0 })
    assert.ok(run.world.bodies.count < 30, 'bodies were hit')
  }
})
