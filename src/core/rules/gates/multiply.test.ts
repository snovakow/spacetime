import assert from 'node:assert/strict'
import test from 'node:test'
import type { Level, Specs } from '../level.ts'
import { kinds } from '../registry.ts'
import { multiply } from './multiply.ts'

const level: Level<Specs> = { id: 'trial', name: 'Trial' }
const naming = { kinds, name: (_id: string, own: string) => own }

await test('a gate that multiplies gives more the more there is', () => {
  assert.equal(multiply.apply(1, { by: 2 }, multiply.tuning), 2)
  assert.equal(multiply.apply(38, { by: 2 }, multiply.tuning), 76)
  assert.equal(multiply.apply(70, { by: 3 }, multiply.tuning), 210)
})

await test('a count stays whole: what a factor with a fraction would leave over is dropped', () => {
  assert.equal(multiply.apply(5, { by: 1.5 }, multiply.tuning), 7)
  assert.equal(multiply.apply(1, { by: 1.5 }, multiply.tuning), 1)
})

await test('its label is its sum', () => {
  assert.equal(multiply.label({ by: 2 }, naming), '×2')
})

await test('its factor is above 1', () => {
  assert.deepEqual(multiply.validate?.({ by: 1.5 }, level, kinds), [])
  for (const by of [1, 0, -2, Number.NaN]) {
    const faults: readonly string[] = multiply.validate?.({ by }, level, kinds) ?? []
    assert.equal(faults.length, 1, String(by))
    assert.match(faults[0], /^A gate that multiplies does so by /)
  }
})
