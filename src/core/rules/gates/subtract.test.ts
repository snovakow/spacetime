import assert from 'node:assert/strict'
import test from 'node:test'
import type { Level, Specs } from '../level.ts'
import { kinds } from '../registry.ts'
import { subtract } from './subtract.ts'

const level: Level<Specs> = { id: 'trial', name: 'Trial' }
const naming = { kinds, name: (_id: string, own: string) => own }

await test('a gate that subtracts takes its amount', () => {
  assert.equal(subtract.apply(10, { by: 3 }, subtract.tuning), 7)
  assert.equal(subtract.apply(3, { by: 3 }, subtract.tuning), 0)
})

await test('it leaves none where it would take more than there is', () => {
  assert.equal(subtract.apply(2, { by: 3 }, subtract.tuning), 0)
  assert.equal(subtract.apply(1, { by: 100 }, subtract.tuning), 0)
})

await test('its label is its sum, with a minus sign and no hyphen', () => {
  assert.equal(subtract.label({ by: 3 }, naming), '−3')
})

await test('its amount is a whole number from 1', () => {
  assert.deepEqual(subtract.validate?.({ by: 3 }, level, kinds), [])
  for (const by of [0, -3, 2.5, Number.NaN]) {
    const faults: readonly string[] = subtract.validate?.({ by }, level, kinds) ?? []
    assert.equal(faults.length, 1, String(by))
    assert.match(faults[0], /^A gate that subtracts takes /)
  }
})
