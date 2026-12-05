import assert from 'node:assert/strict'
import test from 'node:test'
import { createCues } from './cues.ts'
import { fixtureLevel, levelWith } from './fixture.ts'
import type { BuiltLevel, Specs } from './level.ts'
import { pilot } from './pilot.ts'
import { createRandom } from './random.ts'
import { kinds } from './registry.ts'
import type { Intent, Result } from './run.ts'
import { createRun, playThrough } from './run.ts'
import type { StepContext } from './step.ts'
import { mergeTuning } from './tuning.ts'
import type { World } from './world.ts'

const three = (level: BuiltLevel<Specs>, seed = 1): { best: Result; unsteered: Result; worst: Result } => ({
  best: playThrough(level, { seed, pilot: true }),
  unsteered: playThrough(level, { seed, pilot: false }),
  worst: playThrough(level, { seed, pilot: 'worst' }),
})

// What the pilot is handed for a world, as a run would hand it
function contextFor(world: World, level: BuiltLevel<Specs>): StepContext {
  return { kinds, name: (_id, own) => own, level, tuning: mergeTuning(level.play.tuning), rules: [], random: createRandom(1), cues: createCues(world), intent: { steer: 0, pace: 0 }, dt: 1 / 60 }
}

await test('a pilot beats a run with no steering', (t) => {
  const { best, unsteered } = three(fixtureLevel)
  t.diagnostic(`the pilot ends on ${best.count} with ${best.stars} stars, and a run with no steering on ${unsteered.count} with ${unsteered.stars}`)
  assert.equal(best.finished, true)
  assert.equal(unsteered.finished, true)
  assert.ok(best.count > unsteered.count)
  assert.ok(best.stars > unsteered.stars)
  // It takes every gain the fixture offers and passes every loss
  assert.equal(best.count, 210)
})

await test('a pilot seeking the worst ends with one star at most', (t) => {
  const { worst } = three(fixtureLevel)
  t.diagnostic(`the worst-seeking pilot ${worst.finished ? `finishes on ${worst.count} with ${worst.stars} stars` : `is lost ${Math.round(worst.progress * 100)}% of the way along, in ${worst.ticks} ticks`}`)
  assert.ok(!worst.finished || worst.stars <= 1)
  // It passes between the first two gates, takes no pickup, and finds the gate that takes its one unit
  assert.equal(worst.finished, false)
  assert.ok(Math.abs(worst.progress - 0.24) < 1e-3)
})

await test('on a run back, the pilot beats a run with no steering, and takes on the way back what it left on the way out', () => {
  // Out to 300 and back to 100. Between the two, each place has a gate on either side
  const back = levelWith({
    turn: { at: 300, to: 100 },
    pickups: [{ s: [30, 60], x: 0, every: 5, value: 1 }],
    gates: [
      { kind: 'add', by: 3, s: 20, x: -2, width: 3.6 },
      { kind: 'subtract', by: 2, s: 80, x: 0, width: 2.4 },
      { kind: 'add', by: 5, s: 150, x: -2, width: 3.6 },
      { kind: 'add', by: 9, s: 150, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 250, x: 2, width: 3.6 },
      { kind: 'subtract', by: 6, s: 250, x: -2, width: 3.6 },
    ],
  })
  const { best, unsteered, worst } = three(back)
  // 1, +3, seven pickups, past the −2, +9, ×2, and on the way back the +5, and never the −6
  assert.deepEqual([best.finished, best.count], [true, 45])
  // Not steered: seven pickups, then the −2
  assert.deepEqual([unsteered.finished, unsteered.count], [true, 6])
  assert.ok(best.count > unsteered.count)
  assert.equal(worst.finished, false)
})

await test('the pilot picks its side of a wall before the wall begins', () => {
  const walled = (left: number, right: number): BuiltLevel<Specs> =>
    levelWith({
      pickups: [],
      strip: { length: 500, width: 8, walls: [{ s: [100, 200], x: 0 }] },
      gates: [
        { kind: 'add', by: left, s: 130, x: -2, width: 3.6 },
        { kind: 'add', by: right, s: 130, x: 2, width: 3.6 },
      ],
    })
  assert.equal(playThrough(walled(2, 20), { seed: 1 }).count, 21)
  assert.equal(playThrough(walled(20, 2), { seed: 1 }).count, 21)
  // Seeking the worst it takes the lesser side at the most, on whichever side that stands
  assert.ok(playThrough(walled(2, 20), { seed: 1, pilot: 'worst' }).count <= 3)
  assert.ok(playThrough(walled(20, 2), { seed: 1, pilot: 'worst' }).count <= 3)
  // A mass that is not steered runs along the wall, beside both gates
  assert.equal(playThrough(walled(2, 20), { seed: 1, pilot: false }).count, 1)
})

await test('the pilot does not walk into what would empty the mass, whatever stands behind it', () => {
  // A gate that takes five from a mass of three, with a gain of fifty a second behind it on the same line
  const trap = levelWith({
    pickups: [],
    gates: [
      { kind: 'add', by: 2, s: 20, x: 0, width: 7 },
      { kind: 'subtract', by: 5, s: 100, x: 0, width: 2.4 },
      { kind: 'add', by: 50, s: 110, x: 0, width: 2.4 },
    ],
  })
  const { best, unsteered, worst } = three(trap)
  assert.deepEqual([best.finished, best.count], [true, 53])
  assert.equal(unsteered.finished, false)
  assert.equal(worst.finished, false)
  // A loss it can afford is weighed against what stands behind it: with a mass of forty the pilot may pay the five
  assert.ok(playThrough(trap, { seed: 1, mass: 40 }).count >= 87)
})

await test('with nothing in reach, and with no sight, the pilot holds its course', () => {
  const bare = levelWith({ gates: [], pickups: [] })
  const run = createRun(bare, { seed: 1, pilot: true })
  for (let tick = 0; tick < 300; tick++) run.advance(1 / 60, { steer: 1, pace: 0 })
  assert.equal(run.world.centre.x, 0, 'the pilot steers, and the intent handed to a piloted run is not read')
  // A pilot that sees nothing ahead plays the fixture as a run with no steering does
  assert.deepEqual(playThrough(fixtureLevel, { seed: 1, sight: 0 }), playThrough(fixtureLevel, { seed: 1, pilot: false }))
  // And one that sees a little way plays it as well as one that sees far, since the fixture springs nothing
  assert.equal(playThrough(fixtureLevel, { seed: 1, sight: 15 }).count, 210)
})

await test('the pilot writes what it chooses into the intent', () => {
  const run = createRun(fixtureLevel, { seed: 1 })
  const context = contextFor(run.world, fixtureLevel)
  const intent: Intent = { steer: 0, pace: 0.7 }
  // Two seconds from the first gates, with either in easy reach, the pilot holds its line
  pilot(run.world, context, 'best', intent)
  assert.equal(intent.steer, 0)
  assert.equal(intent.pace, 0)
  // A tenth of a second from them, with the +5 to the left and the +2 to the right, the best is the nearest
  // place under the +5, a third of a unit left of the middle
  for (let tick = 0; tick < 114; tick++) run.advance(1 / 60, { steer: 0, pace: 0 })
  pilot(run.world, context, 'best', intent)
  assert.ok(Math.abs(intent.steer * 4 + 1 / 3) < 1e-9, `it steers for ${intent.steer * 4}`)
  // And the worst is to pass between the two
  pilot(run.world, context, 'worst', intent)
  assert.equal(intent.steer, 0)
  // It changes nothing of the world it reads
  const before = structuredClone(run.world)
  pilot(run.world, context, 'best', intent)
  assert.deepEqual(run.world, before)
})

await test('one world gives one choice, whatever was planned before', () => {
  const a = createRun(fixtureLevel, { seed: 1 })
  const b = createRun(fixtureLevel, { seed: 1 })
  const other = createRun(levelWith({ pickups: [] }), { seed: 1, mass: 50 })
  for (let tick = 0; tick < 700; tick++) {
    a.advance(1 / 60, { steer: 0.3, pace: 0 })
    b.advance(1 / 60, { steer: 0.3, pace: 0 })
  }
  const first: Intent = { steer: 0, pace: 0 }
  const second: Intent = { steer: 0, pace: 0 }
  pilot(a.world, contextFor(a.world, fixtureLevel), 'best', first)
  // A plan for another world, laid in between, leaves nothing behind it
  pilot(other.world, contextFor(other.world, other.level), 'worst', { steer: 0, pace: 0 })
  pilot(b.world, contextFor(b.world, fixtureLevel), 'best', second)
  assert.deepEqual(first, second)
})

await test('the pilot takes a place only its shots reach: in line with a blocker past the turn, for the gate it seals', () => {
  // The mass turns at 200, short of a blocker at 215 that no course brings it to, and its shots fly on past the
  // turn. The blocker stands to the right of the mass's way and seals the one gate, which the mass passes twice
  const level = levelWith({
    pickups: [],
    turn: { at: 200, to: 100 },
    verb: { kind: 'fire' },
    gates: [{ kind: 'add', by: 50, s: 150, x: 0, width: 2.4 }],
    blockers: [{ count: 10, s: 215, x: 2.6, width: 1.6, frees: { gates: [0] } }],
  })
  const piloted = createRun(level, { seed: 1, mass: 20, pilot: true })
  let inLine = 0
  let early = 0
  while (!piloted.result) {
    piloted.advance(1 / 60, { steer: 0, pace: 0 })
    const { s, x } = piloted.world.centre
    const lined = Math.abs(x - 2.6) <= 0.8 + 1e-9
    if (lined && !piloted.world.blockers[0].broken) inLine += 1
    // Twenty units stand 1.26 to either side of the centre, so on the middle line none is in the blocker's
    if (lined && s < 150) early += 1
  }
  assert.equal(early, 0, 'it has no reason to stand there before the blocker is in range')
  assert.ok(inLine > 30, `it stood in the blocker's line for ${inLine} ticks while the blocker stood`)
  assert.equal(piloted.world.blockers[0].broken, true)
  assert.equal(piloted.world.gates[0].taken, true)
  assert.deepEqual([piloted.result.finished, piloted.result.count], [true, 70])
  // A mass that is not steered fires up the middle line, past the blocker, and passes over the sealed gate twice
  const unsteered = createRun(level, { seed: 1, mass: 20, pilot: false })
  while (!unsteered.result) unsteered.advance(1 / 60, { steer: 0, pace: 0 })
  assert.deepEqual([unsteered.world.blockers[0].count, unsteered.world.gates[0].sealed, unsteered.result.count], [10, true, 20])
})
