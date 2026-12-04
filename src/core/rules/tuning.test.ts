import assert from 'node:assert/strict'
import test from 'node:test'
import { stub } from './kind.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import { phaseTable } from './step.ts'
import { gatherTuning, mergeTuning, tuning } from './tuning.ts'
import { capacity } from './world.ts'

// The same ten tables with one gate kind of the test's own in them, which has numbers to gather
function withGate(numbers: object): Kinds {
  return { ...kinds, gates: { plus: { built: true, tuning: numbers, apply: (count) => count, label: () => '' }, hollow: stub } }
}

await test('the tuning holds an entry for every phase, and for every kind of every table', () => {
  assert.deepEqual(Object.keys(tuning.phases), Object.keys(phaseTable))
  assert.deepEqual(Object.keys(tuning.kinds), Object.keys(kinds))
  for (const [family, table] of Object.entries(kinds)) {
    const gathered: Record<string, object> = tuning.kinds
    assert.deepEqual(Object.keys(gathered[family]), Object.keys(table), family)
  }
  assert.deepEqual(tuning.capacity, capacity)
})

await test("mergeTuning lays the level's over the game's over the core's", () => {
  const game = { maxSteps: 3, capacity: { units: 10, bodies: 20 } }
  const level = { capacity: { bodies: 30 } }
  const merged = mergeTuning(game, level)
  assert.equal(merged.maxSteps, 3)
  assert.deepEqual(merged.capacity, { units: 10, bodies: 30, shots: tuning.capacity.shots, pickups: tuning.capacity.pickups })
  assert.deepEqual(mergeTuning(undefined, level).capacity, { ...tuning.capacity, bodies: 30 })
  assert.deepEqual(mergeTuning(), tuning)
})

await test("each merge is a copy of its own, and the core's numbers cannot be changed", () => {
  const first = mergeTuning()
  const second = mergeTuning()
  first.capacity.units = 1
  first.maxSteps = 1
  assert.notEqual(second.capacity.units, 1)
  assert.notEqual(tuning.capacity.units, 1)
  assert.throws(() => {
    tuning.maxSteps = 1
  }, TypeError)
  assert.throws(() => {
    tuning.capacity.units = 1
  }, TypeError)
})

await test('the numbers of tables a test hands are gathered, and laid group over group', () => {
  const numbers = { gain: 2, range: [1, 3] }
  const gathered: Record<string, Record<string, object>> = gatherTuning(withGate(numbers)).kinds
  assert.deepEqual(gathered.gates, { plus: numbers, hollow: {} })
  assert.notEqual(gathered.gates.plus, numbers)

  const laid: Record<string, Record<string, object>> = mergeTuning(gatherTuning(withGate(numbers)), gatherTuning(withGate({ gain: 5, range: [4] }))).kinds
  assert.deepEqual(laid.gates.plus, { gain: 5, range: [4] })
  assert.deepEqual(Object.keys(laid.gates), [...Object.keys(kinds.gates), 'plus', 'hollow'])
  const kept: Record<string, Record<string, object>> = mergeTuning(gatherTuning(withGate(numbers)), gatherTuning(withGate({ gain: 5 }))).kinds
  assert.deepEqual(kept.gates.plus, { gain: 5, range: [1, 3] })
})
