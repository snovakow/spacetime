import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel } from '../rules/fixture.ts'
import type { BuiltLevel, Level } from '../rules/level.ts'
import { fixtureGame } from './fixture.ts'
import { defineJourney } from './journey.ts'
import { defineGame, validateGame } from './manifest.ts'
import type { Progress } from './progress.ts'
import { emptyProgress } from './progress.ts'
import { endingFollows, endingOpen, follows, levelOpen, nextOpen } from './unlock.ts'

// A game made here: a journey of four levels, the second with nothing to play yet, ending after its last built
// level; a second journey of one level, with no ending; and no ideas
const first: BuiltLevel = { ...fixtureLevel, id: 'first', name: 'First' }
const unbuilt: Level = { id: 'unbuilt', name: 'Unbuilt' }
const third: BuiltLevel = { ...fixtureLevel, id: 'third', name: 'Third' }
const last: Level = { id: 'last', name: 'Last' }
const alone: BuiltLevel = { ...fixtureLevel, id: 'alone', name: 'Alone' }
const ending = { name: 'The end', opensAfter: 'last-built', skip: 'after-first', steps: [{ ticks: 60, beats: [{ kind: 'one' }] }] } as const
const out = defineJourney({ id: 'out', name: 'Out', rules: [], levels: [first, unbuilt, third, last], ending })
const back = defineJourney({ id: 'back', name: 'Back', rules: [], levels: [alone] })
const game = defineGame({ id: 'made-here-2', title: 'Made here', journeys: [out, back] })

// Progress with these levels finished, on these stars
const done = (stars: Readonly<Record<string, 0 | 1 | 2 | 3>>): Progress => ({ ...emptyProgress, levels: Object.fromEntries(Object.entries(stars).map(([id, count]) => [id, { stars: count, best: 10 }])) })

await test("a game's first levels are open from the start, one in each journey, and a level with nothing to play never is", () => {
  assert.deepEqual(validateGame(game), [])
  assert.equal(levelOpen(game, 'first', emptyProgress), true)
  assert.equal(levelOpen(game, 'alone', emptyProgress), true)
  assert.equal(levelOpen(game, 'third', emptyProgress), false)
  assert.equal(levelOpen(game, 'unbuilt', emptyProgress), false)
  assert.equal(levelOpen(game, 'last', done({ first: 3, third: 3 })), false)
  assert.equal(levelOpen(game, 'nowhere', emptyProgress), false)
})

await test('a level opens once the built level before it is finished, past any with nothing to play', () => {
  assert.equal(levelOpen(game, 'third', done({ first: 1 })), true)
  // A level saved with no stars was not finished
  assert.equal(levelOpen(game, 'third', done({ first: 0 })), false)
  // Nothing crosses from one journey to another
  assert.equal(levelOpen(game, 'third', done({ alone: 3 })), false)
})

await test("what Next leads to: the journey's next built level, then its ending after the level that ending follows", () => {
  assert.deepEqual(follows(game, 'first'), { level: 'third' })
  assert.deepEqual(follows(game, 'third'), { ending: 'out' })
  // A journey with no ending leads nowhere after its last level, and a level the game does not hold nowhere
  assert.equal(follows(game, 'alone'), null)
  assert.equal(follows(game, 'nowhere'), null)

  // An ending that names a level follows it where it can be played, and the last built level where it cannot
  const named = (opensAfter: string) => defineJourney({ ...out, ending: { ...ending, opensAfter } })
  assert.equal(endingFollows(named('first'))?.id, 'first')
  assert.equal(endingFollows(named('last'))?.id, 'third')
  assert.deepEqual(follows({ ...game, journeys: [named('first')] }, 'first'), { level: 'third' })
  assert.equal(follows({ ...game, journeys: [named('first')] }, 'third'), null)
  assert.equal(endingFollows(back), null)
  assert.equal(endingFollows(defineJourney({ ...out, levels: [unbuilt, last] })), null)
})

await test('an ending opens once the level it follows is finished, and never where there is nothing to play', () => {
  assert.equal(endingOpen(out, emptyProgress), false)
  assert.equal(endingOpen(out, done({ first: 3 })), false)
  assert.equal(endingOpen(out, done({ third: 1 })), true)
  assert.equal(endingOpen(back, done({ alone: 3 })), false)
  assert.equal(endingOpen(defineJourney({ ...out, levels: [unbuilt, last] }), done({ unbuilt: 3, last: 3 })), false)
})

await test('a game with no ideas validates, and its title leads to its first open level', () => {
  assert.equal(game.ideas, undefined)
  assert.deepEqual(validateGame(game), [])
  assert.equal(nextOpen(game, emptyProgress), 'first')
  // The first open level not yet finished, then the last open one once all are
  assert.equal(nextOpen(game, done({ first: 2 })), 'third')
  assert.equal(nextOpen(game, done({ first: 2, third: 1 })), 'alone')
  assert.equal(nextOpen(game, done({ first: 2, third: 1, alone: 3 })), 'alone')
  // Nothing to play leads nowhere
  assert.equal(nextOpen(defineGame({ id: 'hollow', title: 'Hollow', journeys: [defineJourney({ id: 'only', name: 'Only', rules: [], levels: [unbuilt] })] }), emptyProgress), null)
})

await test("the core's small game: its second level is locked until its first is finished, then its ending follows", () => {
  assert.equal(levelOpen(fixtureGame, 'fixture', emptyProgress), true)
  assert.equal(levelOpen(fixtureGame, 'fixture-far', emptyProgress), false)
  assert.equal(levelOpen(fixtureGame, 'fixture-far', done({ fixture: 1 })), true)
  assert.deepEqual(follows(fixtureGame, 'fixture'), { level: 'fixture-far' })
  assert.deepEqual(follows(fixtureGame, 'fixture-far'), { ending: 'fixture' })
  assert.equal(endingOpen(fixtureGame.journeys[0], done({ fixture: 3, 'fixture-far': 1 })), true)
})
