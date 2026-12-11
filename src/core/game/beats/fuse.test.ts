import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { fuse } from './fuse.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('the mass draws in on its centre and is one unit at the end, with no view of its own', () => {
  const at = (u: number): { tableau: Tableau; view: null } => {
    const tableau = neutral()
    return { view: fuse.write({}, u, 40, tableau), tableau }
  }
  assert.deepEqual(at(0), { view: null, tableau: { show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 } })
  assert.deepEqual(at(0.5), { view: null, tableau: { show: 'mass', count: 40, zoom: 0, spread: 0.5, dim: 0 } })
  assert.deepEqual(at(1), { view: null, tableau: { show: 'one', count: 1, zoom: 0, spread: 1, dim: 0 } })
  assert.equal('powers' in fuse, false)
})
