import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { multiply } from './multiply.ts'

// A colony well down the strip, and a mass that all but stands still, so the colony is left alone
function start(cast: NonNullable<Play['cast']>, bodies: NonNullable<Play['bodies']>, more: Partial<Play> = {}): Run {
  return createRun(levelWith({ gates: [], pickups: [], speed: 0.001, cast, bodies, ...more }), { seed: 1 })
}

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

// The colony's number as the level counts it, and how many bodies stand in it
const tally = (run: Run, group = 0): [counted: number, bodies: number] => {
  let standing = 0
  for (let row = 0; row < run.world.bodies.count; row++) if (run.world.bodies.group[row] === group) standing += 1
  return [run.world.groups[group * 3], standing]
}

await test("the behaviour's numbers are its own, and the tuning gathers them", () => {
  assert.deepEqual(multiply.tuning, { every: 4, most: 64, apart: 0.3 })
  assert.deepEqual(tuning.kinds.behaviours.multiply, multiply.tuning)
})

await test('a colony left alone doubles on its clock, and its count with it', () => {
  const run = start({ germ: { kind: 'multiply', strength: 1, every: 2, most: 1000 } }, [{ cast: 'germ', s: 100, x: 0, width: 1, count: 3, counted: true }])
  const seen: [tick: number, counted: number, bodies: number][] = []
  for (let tick = 0; tick < 60 * 9; tick++) {
    drive(run, 1)
    const [counted, bodies] = tally(run)
    if (seen.at(-1)?.[1] !== counted) seen.push([run.tick, counted, bodies])
  }
  // Every two seconds, 120 ticks, to the tick: three, six, twelve, twenty-four, forty-eight
  assert.deepEqual(seen, [[1, 3, 3], [120, 6, 6], [240, 12, 12], [360, 24, 24], [480, 48, 48]])
})

await test('the young stand beside their parents, of their cast and as strong, and the colony swells from where it stood', () => {
  const run = start({ other: { kind: 'hold', strength: 1 }, germ: { kind: 'multiply', strength: 2, every: 1, most: 1000 } }, [{ cast: 'germ', s: 100, x: 0, width: 0.1, count: 1 }])
  drive(run, 60 * 5 + 1)
  const bodies = run.world.bodies
  assert.equal(bodies.count, 32)
  let furthest = 0
  for (let row = 0; row < bodies.count; row++) {
    assert.deepEqual([bodies.type[row], bodies.strength[row], bodies.group[row]], [1, 2, 0])
    furthest = Math.max(furthest, Math.hypot(bodies.s[row] - 100, bodies.x[row]))
  }
  // Thirty-two at the bodies' spacing fill a disc of some 1.3 across its radius, and none has left the strip
  assert.ok(furthest > 0.8 && furthest < 2.5, `the furthest stands ${furthest} from where the first stood`)
  // No two stand on one spot
  for (let a = 0; a < bodies.count; a++) for (let b = a + 1; b < bodies.count; b++) assert.ok(Math.hypot(bodies.s[a] - bodies.s[b], bodies.x[a] - bodies.x[b]) > 0.05)
})

await test('a colony stops at the most its level gives it, and takes up again once it has the room', () => {
  const run = start({ germ: { kind: 'multiply', strength: 1, every: 1, most: 20 } }, [{ cast: 'germ', s: 100, x: 0, width: 1, count: 3, counted: true }])
  drive(run, 60 * 2 + 1)
  assert.deepEqual(tally(run), [12, 12])
  drive(run, 60)
  assert.deepEqual(tally(run), [20, 20], 'eight of the twelve found room')
  drive(run, 180)
  assert.deepEqual(tally(run), [20, 20])
  // Half are taken away: the ten left double at their next turn
  run.world.bodies.count = 10
  drive(run, 61)
  assert.deepEqual(tally(run), [20, 20])
})

await test('the level may leave the clock and the most to the behaviour, and a colony that is held does not grow until it is freed', () => {
  const plain = start({ germ: { kind: 'multiply', strength: 1 } }, [{ cast: 'germ', s: 100, x: 0, width: 1, count: 5 }])
  drive(plain, 60 * 4 - 1)
  assert.deepEqual(tally(plain), [5, 5])
  drive(plain, 1)
  assert.deepEqual(tally(plain), [10, 10])
  drive(plain, 60 * 16)
  assert.deepEqual(tally(plain), [64, 64], 'five, ten, twenty, forty, and twenty-four of those found room')

  const held = start(
    { germ: { kind: 'multiply', strength: 1, every: 1 } },
    [{ cast: 'germ', s: 100, x: 0, width: 1, count: 5, held: true }],
    { verb: { kind: 'fire' }, blockers: [{ count: 1, s: 0.05, x: 0, width: 2, frees: { bodies: [0] } }] },
  )
  drive(held, 20)
  assert.deepEqual(tally(held), [5, 5])
  assert.equal(held.world.blockers[0].broken, false)
  // The mass's fire breaks the blocker, and the colony's clocks start from there
  while (!held.world.blockers[0].broken && held.tick < 600) drive(held, 1)
  const freed = held.tick
  drive(held, 59)
  assert.deepEqual(tally(held), [5, 5])
  drive(held, 2)
  assert.deepEqual(tally(held), [10, 10], `freed at tick ${freed}`)
})

await test('validation refuses a clock that is not above nothing and a colony of less than one', () => {
  const faults = (cast: NonNullable<Play['cast']>): readonly string[] => validateLevel(levelWith({ cast }))
  assert.deepEqual(faults({ germ: { kind: 'multiply', strength: 1, every: 3, most: 1 } }), [])
  assert.deepEqual(faults({ germ: { kind: 'multiply', strength: 1, every: 0 } }), ['A body that multiplies does so every 0 seconds, which is not above 0.'])
  assert.deepEqual(faults({ germ: { kind: 'multiply', strength: 1, most: 0 } }), ['A colony grows to 0 at the most, which is not 1 or more.'])
})
