import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyProgress, isBuilt, playThrough, startOf, validateGame } from '../../core/index.ts'
import { game } from './game.ts'

// The game as the page plays it. Nothing here names a level: each built level the manifest holds is played, so
// the test stands as levels are added

const seeds = [1, 2, 3, 4, 5]

await test("the game's folder is its id, and the manifest validates", () => {
  assert.equal(game.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(game.title, 'Spacetime')
  assert.deepEqual(validateGame(game), [])
})

await test('each journey validates alone, in a game made of it', () => {
  for (const journey of game.journeys) assert.deepEqual(validateGame({ id: game.id, title: game.title, journeys: [journey] }), [], journey.id)
})

await test('each built level, started as the page starts it, is finished by the pilot: its count for five seeds', (t) => {
  const built = game.journeys.flatMap((journey) => journey.levels.filter(isBuilt))
  assert.ok(built.length > 0, 'the game has a level to play')
  for (const level of built) {
    const start = startOf(game, level, emptyProgress)
    for (const seed of seeds) {
      const result = playThrough(level, { ...start, seed, pilot: true })
      t.diagnostic(`${level.id}, seed ${seed}: count ${result.count}, ${result.stars} stars, ${result.ticks} ticks, ${result.finished ? 'finished' : 'lost'}`)
      assert.ok(result.finished && result.stars >= 1, `${level.id}, seed ${seed}`)
    }
  }
})
