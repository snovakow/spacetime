import assert from 'node:assert/strict'
import test from 'node:test'
import type { JourneyRule } from '../rules/journeyRules/journeyRule.ts'
import type { Level } from '../rules/level.ts'
import type { Kinds } from '../rules/registry.ts'
import { kinds } from '../rules/registry.ts'
import type { Result } from '../rules/run.ts'
import type { Journey } from './journey.ts'
import { emptyProgress, parseProgress, record, writeProgress } from './progress.ts'
import type { Progress } from './progress.ts'

// A rule made here, so that what a journey carries is tested on its own: it carries a tally, which it makes
// whole from whatever was saved by keeping a whole number that is not below zero
const tally: JourneyRule<number> = {
  built: true,
  tuning: {},
  fresh: () => 0,
  parse: (saved) => (typeof saved === 'number' && Number.isInteger(saved) && saved >= 0 ? saved : 0),
}
const tables: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, fuse: tally } }

// Two journeys of the test's own: one under the rule, with three levels, one of them with nothing to play yet,
// and one under none
const level = (id: string): Level => ({ id, name: id })
const journeys: readonly Journey[] = [
  { id: 'upward', name: 'Upward', rules: ['fuse'], levels: [level('first'), level('second'), level('third')] },
  { id: 'onward', name: 'Onward', rules: [], levels: [level('only')] },
]

const won = (count: number, stars: 0 | 1 | 2 | 3): Result => ({ finished: true, count, stars, ticks: 3600, progress: 1 })
const lost: Result = { finished: false, count: 0, stars: 0, ticks: 900, progress: 0.4 }

// A slot of the test's own, as the shell's storage hands one to the page, holding a text or nothing; and one
// that refuses, as a browser's storage does when it is full, blocked or private
interface Slot {
  read(): string | null
  write(value: string): boolean
}
function holding(): Slot {
  let text: string | null = null
  return {
    read: () => text,
    write(value) {
      text = value
      return true
    },
  }
}
const refusing: Slot = { read: () => null, write: () => false }

await test('a finish is laid in, keeping the most stars and the highest count, and replacing what it carried', () => {
  const once = record(emptyProgress, 'upward', 'first', won(120, 2), { fuse: 4 })
  assert.deepEqual(once, { levels: { first: { stars: 2, best: 120 } }, carried: { upward: { first: { fuse: 4 } } }, endings: [] })
  // Fewer stars and a higher count, then more stars and a lower one: each keeps the better of the two
  const twice = record(once, 'upward', 'first', won(180, 1), { fuse: 2 })
  assert.deepEqual(twice.levels, { first: { stars: 2, best: 180 } })
  assert.deepEqual(twice.carried, { upward: { first: { fuse: 2 } } })
  const thrice = record(twice, 'upward', 'first', won(90, 3), { fuse: 7 })
  assert.deepEqual(thrice.levels, { first: { stars: 3, best: 180 } })
  // A second level beside it, and what the first left is kept
  const beside = record(thrice, 'upward', 'second', won(40, 1), { fuse: 1 })
  assert.deepEqual(beside.carried, { upward: { first: { fuse: 7 }, second: { fuse: 1 } } })
  // What was there before is not changed
  assert.deepEqual(once.levels, { first: { stars: 2, best: 120 } })
  assert.deepEqual(emptyProgress, { levels: {}, carried: {}, endings: [] })
})

await test('a run that was lost lays nothing in', () => {
  assert.equal(record(emptyProgress, 'upward', 'first', lost, { fuse: 9 }), emptyProgress)
  const once = record(emptyProgress, 'onward', 'only', won(50, 1), {})
  assert.equal(record(once, 'onward', 'only', lost, {}), once)
})

await test('progress comes back whole through the text it is saved as, and a storage that refuses loses only what it refused', () => {
  let progress: Progress = emptyProgress
  progress = record(progress, 'upward', 'first', won(120, 2), { fuse: 4 })
  progress = record(progress, 'upward', 'second', won(300, 3), { fuse: 11 })
  progress = record(progress, 'onward', 'only', won(7, 1), {})
  progress = { ...progress, endings: ['upward'] }
  const text = writeProgress(progress)
  assert.equal(JSON.parse(text).version, 1)
  assert.deepEqual(parseProgress(text, journeys, tables), progress)

  // Saved and read again through a slot, as the page does at a finish and as it starts
  const slot = holding()
  assert.equal(slot.write(writeProgress(progress)), true)
  assert.deepEqual(parseProgress(slot.read(), journeys, tables), progress)

  // A storage that refuses keeps nothing and reads nothing, which is nothing done, and nothing is thrown: the
  // run's progress is still held by the page for as long as it is open
  assert.equal(refusing.write(writeProgress(progress)), false)
  assert.deepEqual(parseProgress(refusing.read(), journeys, tables), emptyProgress)
})

await test('what is missing or malformed is dropped, and the rest is kept', () => {
  const read = (saved: unknown): Progress => parseProgress(JSON.stringify(saved), journeys, tables)
  const whole = { version: 1, levels: { first: { stars: 2, best: 120 } }, carried: { upward: { first: { fuse: 4 } } }, endings: ['upward'] }
  assert.deepEqual(read(whole), { levels: whole.levels, carried: whole.carried, endings: whole.endings })

  // Levels and journeys the game no longer has, and endings that are not journeys of it
  assert.deepEqual(read({ ...whole, levels: { ...whole.levels, gone: { stars: 3, best: 9 } }, carried: { ...whole.carried, gone: { a: {} } }, endings: ['upward', 'gone', 3, 'upward'] }), {
    levels: whole.levels,
    carried: whole.carried,
    endings: ['upward'],
  })
  // Stars and best counts that cannot be
  for (const bad of [{ stars: 4, best: 1 }, { stars: 1.5, best: 1 }, { stars: '2', best: 1 }, { stars: 2, best: -1 }, { stars: 2 }, null, 'two']) {
    assert.deepEqual(read({ ...whole, levels: { first: bad, second: { stars: 1, best: 30 } } }).levels, { second: { stars: 1, best: 30 } })
  }
  assert.deepEqual(read({ ...whole, levels: { first: { stars: 2, best: Number.POSITIVE_INFINITY } } }).levels, {})
  // What a rule carried is made whole by the rule, and what a rule the journey does not play by carried is
  // dropped
  assert.deepEqual(read({ ...whole, carried: { upward: { first: { fuse: -3, lineage: 'swift' }, second: 'nothing' } } }).carried, { upward: { first: { fuse: 0 } } })
  assert.deepEqual(read({ ...whole, carried: { onward: { only: { fuse: 2 } } } }).carried, { onward: { only: {} } })
  // Parts that are not of their shape
  assert.deepEqual(read({ version: 1, levels: [], carried: 'none', endings: {} }), { levels: {}, carried: {}, endings: [] })
  assert.deepEqual(read({ version: 1 }), { levels: {}, carried: {}, endings: [] })

  // Progress of another version, and text that is not progress at all, are taken as nothing done
  assert.equal(read({ ...whole, version: 2 }), emptyProgress)
  assert.equal(read({ levels: whole.levels }), emptyProgress)
  assert.equal(read([whole]), emptyProgress)
  assert.equal(read(null), emptyProgress)
  assert.equal(parseProgress('{ not json', journeys, tables), emptyProgress)
  assert.equal(parseProgress('', journeys, tables), emptyProgress)
  assert.equal(parseProgress(null, journeys, tables), emptyProgress)
})

await test('a rule that is not built yet keeps what it carried as it was saved, for the day it is', () => {
  const plain: readonly Journey[] = [{ ...journeys[0], rules: ['lineage'] }]
  assert.deepEqual(parseProgress(JSON.stringify({ version: 1, levels: {}, carried: { upward: { first: { lineage: ['swift'] } } }, endings: [] }), plain, kinds).carried, {
    upward: { first: { lineage: ['swift'] } },
  })
})
