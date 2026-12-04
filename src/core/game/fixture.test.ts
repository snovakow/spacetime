import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel } from '../rules/fixture.ts'
import { playThrough } from '../rules/run.ts'
import { fixtureGame } from './fixture.ts'
import { startOf, validateGame } from './manifest.ts'
import { emptyProgress } from './progress.ts'

await test("the core's own small game validates: one journey, of the rules' own level, under no rules", () => {
  assert.deepEqual(validateGame(fixtureGame), [])
  assert.deepEqual([fixtureGame.id, fixtureGame.title], ['fixture', 'Fixture'])
  assert.equal(fixtureGame.journeys.length, 1)
  const [journey] = fixtureGame.journeys
  assert.deepEqual([journey.id, journey.name], ['fixture', 'Fixture'])
  assert.deepEqual(journey.rules, [])
  assert.deepEqual(journey.levels, [fixtureLevel])
  assert.equal(journey.levels[0], fixtureLevel)
  // It names no look, so it is drawn with whatever the core draws it with
  assert.equal(fixtureLevel.look, undefined)
  assert.deepEqual(validateGame(fixtureGame, []), [])
})

await test('it cannot be changed, since every test and the page share it', () => {
  assert.ok(Object.isFrozen(fixtureGame))
  assert.ok(Object.isFrozen(fixtureGame.journeys))
  assert.ok(Object.isFrozen(fixtureGame.journeys[0]))
  assert.ok(Object.isFrozen(fixtureGame.journeys[0].rules))
  assert.ok(Object.isFrozen(fixtureGame.journeys[0].levels))
  assert.ok(Object.isFrozen(fixtureLevel))
})

await test('a run made from it as a page makes one ends as the level ends by itself', () => {
  const start = startOf(fixtureGame, fixtureLevel, emptyProgress)
  assert.deepEqual(start, { rules: [], carried: undefined, tuning: undefined, words: undefined })
  for (const pilot of [true, false, 'worst'] as const) {
    assert.deepEqual(playThrough(fixtureLevel, { ...start, seed: 1, pilot }), playThrough(fixtureLevel, { seed: 1, pilot }))
  }
  assert.deepEqual(playThrough(fixtureLevel, { ...start, seed: 1 }), { finished: true, count: 210, stars: 3, ticks: 3000, progress: 1 })
})

await test('nothing is kept of it yet: the progress a page starts from is empty, and cannot be changed', () => {
  assert.deepEqual(emptyProgress, { levels: {}, carried: {}, endings: [] })
  assert.ok(Object.isFrozen(emptyProgress) && Object.isFrozen(emptyProgress.levels) && Object.isFrozen(emptyProgress.carried) && Object.isFrozen(emptyProgress.endings))
})
