import assert from 'node:assert/strict'
import test from 'node:test'
import { numbersFor, stub, stubPhase } from './kind.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import { gatherTuning, mergeTuning, tuning } from './tuning.ts'

// The same ten tables with one gate kind of the test's own in them, under an id the registry does not hold
const tables: Kinds = { ...kinds, gates: { plus: { built: true, tuning: { gain: 2 }, apply: (count) => count, label: () => '' }, hollow: stub } }

await test('the stub of a kind and the stub of a phase cannot be changed', () => {
  assert.equal(stub.built, false)
  assert.ok(Object.isFrozen(stub))
  assert.ok(Object.isFrozen(stub.tuning))
  assert.ok(Object.isFrozen(stubPhase))
  assert.ok(Object.isFrozen(stubPhase.tuning))
})

const isFamily = (name: string): name is keyof Kinds => Object.hasOwn(kinds, name)

await test("a kind's numbers are found in a run's tuning by its family and id, whatever tables it was gathered from", () => {
  const run = mergeTuning(gatherTuning(tables))
  assert.deepEqual(numbersFor(run, 'gates', 'plus'), { gain: 2 })
  assert.deepEqual(numbersFor(run, 'gates', 'hollow'), {})
})

await test("in the core's tuning every kind of the registry has its own numbers as it declares them", () => {
  const loose: Kinds = kinds
  let seen = 0
  for (const family of Object.keys(kinds)) {
    if (!isFamily(family)) continue
    for (const [id, kind] of Object.entries(loose[family])) {
      assert.deepEqual(numbersFor(tuning, family, id), kind.tuning, `${family} ${id}`)
      seen += 1
    }
  }
  assert.equal(seen, 45)
})

await test("the numbers found are the run's own copy, so what is laid over them or changed in them is what a kind is handed", () => {
  const run = mergeTuning(gatherTuning(tables), gatherTuning({ ...tables, gates: { plus: { built: true, tuning: { gain: 5 }, apply: (count) => count, label: () => '' } } }))
  const numbers: { gain?: number } = numbersFor(run, 'gates', 'plus')
  assert.equal(numbers.gain, 5)
  numbers.gain = 7
  assert.deepEqual(numbersFor(run, 'gates', 'plus'), { gain: 7 })
  assert.deepEqual(numbersFor(mergeTuning(gatherTuning(tables)), 'gates', 'plus'), { gain: 2 })
})
