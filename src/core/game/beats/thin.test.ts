import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { thin } from './thin.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('the mass spreads and dims until it is even, and keeps its count', () => {
  const at = (u: number): Tableau => {
    const tableau = neutral()
    assert.equal(thin.write({}, u, 40, tableau), null)
    return tableau
  }
  assert.deepEqual(at(0), neutral())
  assert.deepEqual(at(0.5), { show: 'mass', count: 40, zoom: 0, spread: 4, dim: 0.45 })
  assert.deepEqual(at(1), { show: 'mass', count: 40, zoom: 0, spread: 7, dim: 0.9 })
  assert.ok(at(0.25).spread < at(0.75).spread && at(0.25).dim < at(0.75).dim)
})
