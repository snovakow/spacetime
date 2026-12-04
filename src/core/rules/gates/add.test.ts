import assert from 'node:assert/strict'
import test from 'node:test'
import type { Level, Specs } from '../level.ts'
import { kinds } from '../registry.ts'
import { add } from './add.ts'

const level: Level<Specs> = { id: 'trial', name: 'Trial' }
const naming = { kinds, name: (_id: string, own: string) => own }

await test('a gate that adds gives its amount, whatever the count', () => {
  assert.equal(add.apply(1, { by: 4 }, add.tuning), 5)
  assert.equal(add.apply(250, { by: 4 }, add.tuning), 254)
  assert.equal(add.apply(0, { by: 10 }, add.tuning), 10)
})

await test('its label is its sum', () => {
  assert.equal(add.label({ by: 10 }, naming), '+10')
})

await test('its amount is a whole number from 1', () => {
  assert.deepEqual(add.validate?.({ by: 1 }, level, kinds), [])
  for (const by of [0, -3, 2.5, Number.NaN]) {
    const faults: readonly string[] = add.validate?.({ by }, level, kinds) ?? []
    assert.equal(faults.length, 1, String(by))
    assert.match(faults[0], /^A gate that adds gives /)
  }
})
