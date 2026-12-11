import assert from 'node:assert/strict'
import test from 'node:test'
import type { Tableau } from '../tableau.ts'
import type { CountSpec } from './count.ts'
import { count, dateAt } from './count.ts'

const neutral = (): Tableau => ({ show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 })

// The view at u, with the tableau it left
const at = (spec: CountSpec, u: number): { tableau: Tableau; view: number } => {
  const tableau = neutral()
  return { view: count.write(spec, u, 40, tableau), tableau }
}

await test('a count through the years reads how many have passed since it began, and spans no power of ten', () => {
  const spec: CountSpec = { from: -3.8e9, to: -1e9, by: 'years' }
  assert.equal(count.powers?.(spec), 0)
  const untouched = { show: 'mass', count: 40, zoom: 0, spread: 1, dim: 0 }
  assert.deepEqual(at(spec, 0), { view: 0, tableau: untouched })
  assert.deepEqual(at(spec, 0.5), { view: 1.4e9, tableau: untouched })
  assert.deepEqual(at(spec, 1), { view: 2.8e9, tableau: untouched })
})

await test('a count by powers reads its date, evenly through the powers, and may end on infinity', () => {
  const spec: CountSpec = { from: 100, to: 1e100, by: 'powers', last: 'infinity' }
  assert.equal(count.powers?.(spec), 98)
  assert.equal(at(spec, 0).view, 100)
  assert.ok(Math.abs(Math.log10(at(spec, 0.5).view) - 51) < 1e-12)
  assert.equal(at(spec, 1).view, Infinity)
  assert.ok(Math.abs(Math.log10(at({ ...spec, last: undefined }, 1).view) - 100) < 1e-12)
  // It leaves the picture to the beats beside it
  assert.deepEqual(at(spec, 0.5).tableau, neutral())
  assert.ok(Math.abs(Math.log10(dateAt(spec, 0.25)) - 26.5) < 1e-12)
})
