import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel } from '../rules/fixture.ts'
import { stub } from '../rules/kind.ts'
import { isBuilt } from '../rules/level.ts'
import type { Kinds } from '../rules/registry.ts'
import { kinds } from '../rules/registry.ts'
import { playThrough } from '../rules/run.ts'
import { fixtureGame } from './fixture.ts'
import { shown, startOf, validateGame } from './manifest.ts'
import { emptyProgress } from './progress.ts'

// The registry's tables with the one rule the game names not built, whatever the registry has built of it
const unbuilt: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, fuse: stub } }

await test("the core's own small game validates: one journey, of the rules' own level at two places, under one rule", () => {
  assert.deepEqual(validateGame(fixtureGame), [])
  assert.deepEqual(validateGame(fixtureGame, []), [])
  assert.deepEqual([fixtureGame.id, fixtureGame.title], ['fixture', 'Fixture'])
  assert.equal(fixtureGame.journeys.length, 1)
  const [journey] = fixtureGame.journeys
  assert.deepEqual([journey.id, journey.name], ['fixture', 'Fixture'])
  assert.deepEqual(journey.rules, ['fuse'])

  // Its levels are the rules' own, under two ids and at two places
  const [near, far] = journey.levels
  assert.equal(journey.levels.length, 2)
  assert.deepEqual([near.id, near.name, near.place], ['fixture', 'Fixture', { clock: 1 }])
  assert.deepEqual([far.id, far.name, far.place], ['fixture-far', 'Fixture, far', { clock: 1000 }])
  for (const level of journey.levels) {
    assert.ok(isBuilt(level))
    assert.equal(level.play, fixtureLevel.play)
    // Neither names a look, so each is drawn with whatever the core draws it with
    assert.equal(level.look, undefined)
  }
})

await test('it declares one of everything a game may: an axis, an idea with a map, a passage, an ending and a dial', () => {
  const [journey] = fixtureGame.journeys
  assert.deepEqual(Object.keys(fixtureGame.axes ?? {}), ['clock'])
  assert.equal(fixtureGame.axes?.clock.format(1), '1 second')
  assert.equal(fixtureGame.axes?.clock.format(1000), '17 minutes')

  // The journey stands on that axis, on a ladder that holds both its levels and its one mark
  assert.equal(journey.along, 'clock')
  const { span, levelSpan = 1 } = journey
  assert.ok(span && span.to !== null)
  for (const level of journey.levels) {
    const at = (level.place?.clock ?? 0) * levelSpan
    assert.ok(at > span.from && at < span.to, `${level.id} stands at ${at}`)
  }
  assert.equal(journey.hands, true)
  assert.deepEqual(journey.marks?.map((mark) => [mark.id, mark.at, mark.source !== undefined]), [['beat', 1, true]])
  assert.deepEqual(journey.rungs?.map((rung) => rung.id), ['near', 'far'])

  // Its one idea shows that journey on a pair of ladders, of which it has one
  assert.deepEqual(fixtureGame.ideas, [{ id: 'fixture', name: 'Fixture', journeys: ['fixture'], map: { kind: 'ladders' } }])

  // A passage of one beat, an ending of one beat, and a dial read from the axis against the mark
  assert.deepEqual(journey.passage, { along: 'clock', steps: [{ beats: [{ kind: 'regear' }] }] })
  assert.deepEqual(journey.ending, { name: 'The end', opensAfter: 'last-built', skip: 'after-first', steps: [{ ticks: 180, beats: [{ kind: 'one' }] }] })
  assert.deepEqual(journey.dials, { clock: 'clock', marks: ['beat'] })
})

await test('it cannot be changed, since every test and the page share it', () => {
  const frozen = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return
    assert.ok(Object.isFrozen(value))
    for (const inner of Object.values(value)) frozen(inner)
  }
  frozen(fixtureGame)
  assert.ok(Object.isFrozen(fixtureLevel))
})

await test('a run made from it as a page makes one ends as the level ends by itself, its rule passed over until it is built', () => {
  for (const level of fixtureGame.journeys[0].levels) {
    assert.ok(isBuilt(level))
    const start = startOf(fixtureGame, level, emptyProgress)
    assert.deepEqual(start, { rules: ['fuse'], carried: undefined, tuning: undefined, words: undefined })
    for (const pilot of [true, false, 'worst'] as const) {
      assert.deepEqual(playThrough(level, { ...start, seed: 1, pilot, kinds: unbuilt }), playThrough(fixtureLevel, { seed: 1, pilot }))
    }
    assert.deepEqual(playThrough(level, { ...start, seed: 1, kinds: unbuilt }), { finished: true, count: 210, stars: 3, ticks: 3000, progress: 1 })
  }
  // And a rule not built shows nothing beside the map
  assert.deepEqual(shown(fixtureGame, 'fixture', emptyProgress, unbuilt), [])
})

await test('nothing is kept of it yet: the progress a page starts from is empty, and cannot be changed', () => {
  assert.deepEqual(emptyProgress, { levels: {}, carried: {}, endings: [] })
  assert.ok(Object.isFrozen(emptyProgress) && Object.isFrozen(emptyProgress.levels) && Object.isFrozen(emptyProgress.carried) && Object.isFrozen(emptyProgress.endings))
})
