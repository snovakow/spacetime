import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { dark } from './dark.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('nothing is shown, and the whole picture is dark, through the step', () => {
  for (const u of [0, 0.5, 1]) {
    const tableau = neutral()
    assert.equal(dark.write({}, u, 40, tableau), null)
    assert.deepEqual(tableau, { show: 'none', count: 40, zoom: 0, spread: 1, dim: 1 })
  }
})
