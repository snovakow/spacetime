import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { fixtureLevel } from '../fixture.ts'
import { kinds } from '../registry.ts'
import type { Carried, Run, RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { fuse } from './fuse.ts'

// The fixture under the fuse: steered well it ends on 210, past its critical mass of 200; not steered, on 9;
// steered badly it is lost
const start = (options: Partial<RunOptions> = {}): Run => createRun(fixtureLevel, { seed: 1, rules: ['fuse'], ...options })

function finished(options: Partial<RunOptions> = {}): Run {
  const run = start(options)
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  return run
}

const naming = { kinds, name: (_id: string, own: string): string => own }

await test("the rule's number is its own, and the tuning gathers it", () => {
  assert.deepEqual(fuse.tuning, { headStart: 5 })
  assert.deepEqual(tuning.kinds.journeyRules.fuse, fuse.tuning)
})

await test('a new journey carries nothing fused, and its first level starts on one', () => {
  assert.deepEqual(fuse.fresh(), { mass: 0, stars: 0 })
  const run = start()
  assert.equal(run.count, 1)
  assert.equal(run.world.units.count, 1)
  assert.deepEqual(run.shows(), [])
})

await test("the final mass becomes the next level's first unit: a finish carries on its count and its stars", () => {
  const piloted = finished({ pilot: true })
  assert.deepEqual([piloted.result?.count, piloted.result?.stars], [210, 3])
  assert.deepEqual(piloted.carry(null), { fuse: { mass: 210, stars: 3 } })

  const unsteered = finished()
  assert.deepEqual([unsteered.result?.count, unsteered.result?.stars], [9, 1])
  assert.deepEqual(unsteered.carry(null), { fuse: { mass: 9, stars: 1 } })

  // A mass that was lost fuses into nothing
  const lost = finished({ pilot: 'worst' })
  assert.equal(lost.result?.finished, false)
  assert.deepEqual(lost.carry(null), { fuse: { mass: 0, stars: 0 } })
})

await test("a three-star finish gives the next level's first unit its head start, and any other finish gives it none", () => {
  const after = (carried: Carried): Run => start({ carried })
  // Three stars: the level begins on the rule's count
  const ahead = after(finished({ pilot: true }).carry(null))
  assert.equal(ahead.count, 5)
  assert.equal(ahead.world.units.count, 5)
  assert.deepEqual(ahead.shows(), [{ id: 'fuse', name: 'Fused', line: '210 fused into one, with a head start' }])

  // One star, or two: the mass still fuses, into a first unit that starts as any does
  const level = after(finished().carry(null))
  assert.equal(level.count, 1)
  assert.equal(level.world.units.count, 1)
  assert.deepEqual(level.shows(), [{ id: 'fuse', name: 'Fused', line: '9 fused into one' }])
  assert.equal(after({ fuse: { mass: 150, stars: 2 } }).count, 1)

  // The head start is the journey's to set, through the game's numbers, and carries through the level
  assert.equal(start({ carried: { fuse: { mass: 210, stars: 3 } }, tuning: { kinds: { journeyRules: { fuse: { headStart: 12 } } } } }).count, 12)
  const run = finished({ carried: { fuse: { mass: 210, stars: 3 } } })
  // Not steered, the four more are carried to the last gate, which leaves a third: 33 where it was 29, so 11
  assert.equal(run.result?.count, 11)
})

await test('a second finish of a level replaces what the first left, for better or worse', () => {
  const first = finished({ pilot: true })
  const second = finished()
  // What a level carries on is its own finish alone: nothing of what was brought to it, nor of an earlier finish
  assert.deepEqual(second.carry(null), { fuse: { mass: 9, stars: 1 } })
  assert.deepEqual(fuse.end?.({ mass: 210, stars: 3 }, second.world, second.result ?? first.result!, null, fuse.tuning), { mass: 9, stars: 1 })
  assert.deepEqual(fuse.end?.({ mass: 9, stars: 1 }, first.world, first.result!, null, fuse.tuning), { mass: 210, stars: 3 })
  // So the level after it starts from the second finish, with no head start, though the first had won one
  assert.equal(start({ carried: second.carry(null) }).count, 1)
  assert.equal(start({ carried: first.carry(null) }).count, 5)
})

await test('what was saved is made whole: anything malformed is nothing fused', () => {
  assert.deepEqual(fuse.parse({ mass: 210, stars: 3 }), { mass: 210, stars: 3 })
  assert.deepEqual(fuse.parse({ mass: 12.7, stars: 2 }), { mass: 12, stars: 2 })
  assert.deepEqual(fuse.parse({ mass: 40, stars: 7 }), { mass: 40, stars: 0 })
  assert.deepEqual(fuse.parse({ mass: 40 }), { mass: 40, stars: 0 })
  for (const saved of [undefined, null, 4, 'fused', [], {}, { mass: 0, stars: 3 }, { mass: -3, stars: 1 }, { mass: '9', stars: 1 }, { mass: Infinity, stars: 3 }, { mass: NaN }]) {
    assert.deepEqual(fuse.parse(saved), { mass: 0, stars: 0 }, JSON.stringify(saved))
  }
  // Nothing fused starts a level as a new journey does
  assert.equal(start({ carried: { fuse: 'nonsense' } }).count, 1)
})

await test('it shows what fused, its thousands parted, in the words the game gives', () => {
  assert.deepEqual(fuse.shows?.({ mass: 0, stars: 0 }, naming), [])
  assert.deepEqual(fuse.shows?.({ mass: 1630, stars: 2 }, naming), [{ id: 'fuse', name: 'Fused', line: '1,630 fused into one' }])
  assert.deepEqual(fuse.shows?.({ mass: 1234567, stars: 3 }, naming), [{ id: 'fuse', name: 'Fused', line: '1,234,567 fused into one, with a head start' }])
  assert.deepEqual(fuse.shows?.({ mass: 7, stars: 1 }, { ...naming, name: (id) => (id === 'fuse' ? 'Joined' : id) }), [{ id: 'fuse', name: 'Joined', line: '7 fused into one' }])
})
