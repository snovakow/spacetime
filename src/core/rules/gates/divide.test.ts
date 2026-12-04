import assert from 'node:assert/strict'
import test from 'node:test'
import type { Level, Specs } from '../level.ts'
import { kinds } from '../registry.ts'
import { divide } from './divide.ts'

const level: Level<Specs> = { id: 'trial', name: 'Trial' }
const naming = { kinds, name: (_id: string, own: string) => own }

await test('a gate that divides leaves its share of the count', () => {
  assert.equal(divide.apply(10, { by: 2 }, divide.tuning), 5)
  assert.equal(divide.apply(210, { by: 3 }, divide.tuning), 70)
})

await test('a divide rounds down', () => {
  assert.equal(divide.apply(11, { by: 2 }, divide.tuning), 5)
  assert.equal(divide.apply(29, { by: 3 }, divide.tuning), 9)
  assert.equal(divide.apply(7, { by: 2.5 }, divide.tuning), 2)
})

await test('a lone unit that is divided is gone', () => {
  assert.equal(divide.apply(1, { by: 2 }, divide.tuning), 0)
})

await test('its label is its sum', () => {
  assert.equal(divide.label({ by: 2 }, naming), '÷2')
})

await test('its divisor is above 1', () => {
  assert.deepEqual(divide.validate?.({ by: 3 }, level, kinds), [])
  for (const by of [1, 0, -2, Number.NaN]) {
    const faults: readonly string[] = divide.validate?.({ by }, level, kinds) ?? []
    assert.equal(faults.length, 1, String(by))
    assert.match(faults[0], /^A gate that divides does so by /)
  }
})
