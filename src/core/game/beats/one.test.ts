import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { one } from './one.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('one unit is there, lit, through the step', () => {
  for (const u of [0, 0.5, 1]) {
    const tableau = neutral()
    assert.equal(one.write({}, u, 40, tableau), null)
    assert.deepEqual(tableau, { show: 'one', count: 1, zoom: 0, spread: 1, dim: 0 })
  }
})
