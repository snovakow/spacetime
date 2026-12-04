import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel, levelWith } from './fixture.ts'
import { stub } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import { validateLevel } from './level.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import type { Result } from './run.ts'
import { createRun, playThrough } from './run.ts'

await test("the core's own level validates, and names only what is built", () => {
  assert.deepEqual(validateLevel(fixtureLevel), [])
  assert.deepEqual([fixtureLevel.id, fixtureLevel.name], ['fixture', 'Fixture'])
  // Fifty seconds at its speed
  assert.equal(fixtureLevel.play.strip.length / fixtureLevel.play.speed, 50)
  assert.deepEqual([...new Set(fixtureLevel.play.gates.map((gate) => gate.kind))].sort(), ['add', 'divide', 'multiply', 'subtract'])
})

await test('its arithmetic is what its own lines say: steered well, not steered, and steered badly', () => {
  // +5, sixteen pickups, ×2, +10, sixteen pickups, ×3
  assert.equal((1 + 5 + 16) * 2 + 10 + 16, 70)
  assert.deepEqual(playThrough(fixtureLevel, { seed: 1, pilot: true }), { finished: true, count: 210, stars: 3, ticks: 3000, progress: 1 })
  // Sixteen pickups, −4, sixteen pickups, ÷3 rounded down
  assert.equal(Math.floor((1 + 16 - 4 + 16) / 3), 9)
  assert.deepEqual(playThrough(fixtureLevel, { seed: 1, pilot: false }), { finished: true, count: 9, stars: 1, ticks: 3000, progress: 1 })
  // Nothing, until the −3 at 120 of the 500
  const worst = playThrough(fixtureLevel, { seed: 1, pilot: 'worst' })
  assert.deepEqual({ ...worst, progress: 0 }, { finished: false, count: 0, stars: 0, ticks: 720, progress: 0 })
  assert.ok(Math.abs(worst.progress - 120 / 500) < 1e-9)
  // Critical mass is within reach, and only just: the pilot's count is the most the level gives
  assert.ok(fixtureLevel.play.stars[1] <= 210 && fixtureLevel.play.stars[1] > 210 / 3)
})

await test('at two paces: the faster takes fewer ticks, and its gates give more', (t) => {
  // A rule made here, which sets the pace it is handed as the level begins
  const paced: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => 1, parse: (saved) => saved, begin: (world, carried) => void (world.pace = typeof carried === 'number' ? carried : 1) } } }
  const at = (pace: number, pilot: boolean): Result => playThrough(fixtureLevel, { seed: 1, pilot, kinds: paced, rules: ['pace'], carried: { pace } })
  const level = at(1, true)
  const faster = at(1.5, true)
  t.diagnostic(`the fixture at the level's own pace: ${level.ticks} ticks, a count of ${level.count}; at one and a half times it: ${faster.ticks} ticks, a count of ${faster.count}`)
  assert.deepEqual(level, playThrough(fixtureLevel, { seed: 1 }), "at the level's own pace the rule changes nothing")
  assert.ok(Math.abs(faster.ticks - 2000) <= 1, `${faster.ticks} ticks`)
  assert.ok(faster.ticks < level.ticks)
  // +5 gives 7, ×2 gives half as much again, +10 gives 15, and so does ×3; the pickups give what they did
  assert.equal(faster.count, 1 + 7 + 16 + 36 + 15 + 16 + 273)
  assert.ok(faster.count > level.count)
  // What a gate takes is the same at any pace, so the run that is not steered ends as it did, sooner
  const unsteered = at(1.5, false)
  assert.deepEqual([unsteered.count, unsteered.stars], [9, 1])
  assert.ok(Math.abs(unsteered.ticks - 2000) <= 1)
})

await test('a level built with the fixture takes its keys whole from the change, and leaves the fixture as it was', () => {
  const before = structuredClone(fixtureLevel)
  const level = levelWith({ speed: 20, gates: [{ kind: 'add', by: 1, s: 30, x: 0, width: 2 }], turn: { at: 300, to: 100 } })
  assert.deepEqual([level.id, level.name], ['fixture', 'Fixture'])
  assert.equal(level.play.speed, 20)
  assert.deepEqual(level.play.gates, [{ kind: 'add', by: 1, s: 30, x: 0, width: 2 }])
  assert.deepEqual(level.play.turn, { at: 300, to: 100 })
  // What the change leaves out is the fixture's own
  assert.equal(level.play.strip, fixtureLevel.play.strip)
  assert.equal(level.play.pickups, fixtureLevel.play.pickups)
  assert.equal(level.play.stars, fixtureLevel.play.stars)
  assert.deepEqual(levelWith({}), fixtureLevel)
  assert.notEqual(levelWith({}).play, fixtureLevel.play)
  assert.deepEqual(fixtureLevel, before)
  // And it cannot be changed, by a test or by anything else
  assert.ok(Object.isFrozen(fixtureLevel) && Object.isFrozen(fixtureLevel.play) && Object.isFrozen(fixtureLevel.play.gates) && Object.isFrozen(fixtureLevel.play.gates[0]) && Object.isFrozen(fixtureLevel.play.strip))
  assert.equal(Object.isFrozen(level.play), false)
})

await test("the tuning of a change is the level's own", () => {
  assert.equal(fixtureLevel.play.tuning, undefined)
  assert.equal(levelWith({}).play.tuning, undefined)
  const level = levelWith({ tuning: { maxSteps: 3, phases: { steer: { rate: 6 } } } })
  assert.deepEqual(level.play.tuning, { maxSteps: 3, phases: { steer: { rate: 6 } } })
  const run = createRun(level, { seed: 1, tuning: { maxSteps: 4, phases: { steer: { rate: 9 } } } })
  assert.equal(run.advance(1, { steer: 1, pace: 0 }), 3)
  assert.ok(Math.abs(run.world.centre.x - 0.3) < 1e-9)
})

await test('a change may name kinds of tables made in a test, and gives a level over any tables', () => {
  // A gate kind made here, under an id the registry does not hold
  const tables: Kinds = { ...kinds, gates: { ...kinds.gates, treble: { built: true, tuning: {}, apply: (count) => count * 3, label: () => '×3' }, hollow: stub } }
  const own: BuiltLevel<Specs> = levelWith({ pickups: [], gates: [{ kind: 'treble', s: 30, x: 0, width: 4 }] })
  assert.deepEqual(validateLevel(own, tables), [])
  assert.equal(playThrough(own, { seed: 1, pilot: false, kinds: tables }).count, 3)
  assert.deepEqual(validateLevel(own), ["Gate 0 names 'treble', which no table holds."])
  assert.deepEqual(validateLevel(levelWith({ gates: [{ kind: 'hollow', s: 30, x: 0, width: 4 }] }), tables), ["Gate 0 names 'hollow', which is not built yet."])
  // A change that names only the registry's kinds gives a level a game could write
  const games: BuiltLevel = levelWith({ gates: [{ kind: 'divide', by: 2, s: 30, x: 0, width: 4 }] })
  assert.deepEqual(validateLevel(games), [])
})
