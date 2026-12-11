import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { words } from './words.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('its view is the key of its line, and the picture is left as it is', () => {
  for (const u of [0, 0.5, 1]) {
    const tableau = neutral()
    assert.equal(words.write({ key: 'a-line' }, u, 40, tableau), 'a-line')
    assert.deepEqual(tableau, neutral())
  }
})
