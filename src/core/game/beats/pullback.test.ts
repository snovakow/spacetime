import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { pullback } from './pullback.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('one unit stands while the view draws back through the powers between its two sizes', () => {
  const spec = { from: 1e-6, to: 1e2 }
  assert.equal(pullback.powers?.(spec), 8)
  const at = (u: number): { tableau: Tableau; view: number } => {
    const tableau = neutral()
    return { view: pullback.write(spec, u, 40, tableau), tableau }
  }
  assert.deepEqual(at(0), { view: -6, tableau: { show: 'one', count: 1, zoom: 0, spread: 1, dim: 0 } })
  assert.deepEqual(at(0.5), { view: -2, tableau: { show: 'one', count: 1, zoom: 4, spread: 1, dim: 0 } })
  assert.deepEqual(at(1), { view: 2, tableau: { show: 'one', count: 1, zoom: 8, spread: 1, dim: 0 } })
})

await test('from a larger size to a smaller it draws in, and with an end missing it stands still', () => {
  const tableau = neutral()
  assert.equal(pullback.powers?.({ from: 100, to: 1 }), 2)
  pullback.write({ from: 100, to: 1 }, 1, 40, tableau)
  assert.equal(tableau.zoom, -2)
  assert.equal(pullback.powers?.({ from: 100 }), 0)
  assert.equal(pullback.write({}, 0.5, 40, neutral()), 0)
})
