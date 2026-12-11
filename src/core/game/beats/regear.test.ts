import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import { regear } from './regear.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

await test('the focus climbs from one clock to the other through the powers between, and the picture is left as it is', () => {
  const spec = { from: 1e-9, to: 1e-3 }
  assert.equal(regear.powers?.(spec), 6)
  const at = (u: number): { tableau: Tableau; view: number } => {
    const tableau = neutral()
    return { view: regear.write(spec, u, 40, tableau), tableau }
  }
  assert.deepEqual(at(0), { view: -9, tableau: neutral() })
  assert.deepEqual(at(0.5), { view: -6, tableau: neutral() })
  assert.deepEqual(at(1), { view: -3, tableau: neutral() })
  assert.equal(regear.powers?.({}), 0)
})
