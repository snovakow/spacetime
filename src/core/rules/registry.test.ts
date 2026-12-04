import assert from 'node:assert/strict'
import test from 'node:test'
import { stub } from './kind.ts'
import type { Kinds } from './registry.ts'
import * as registry from './registry.ts'
import { kinds } from './registry.ts'
import { tuning } from './tuning.ts'

// Every table of the rules, with every id it holds. A table lands whole, so this list is the same whichever of
// its kinds are built: building a kind fills its file, and changes neither a table nor this test
const ids = {
  gates: ['add', 'multiply', 'subtract', 'divide', 'trait'],
  gateWays: ['moves', 'pair', 'timed'],
  formations: ['rows', 'rings', 'disc'],
  verbs: ['fire', 'engulf', 'harvest'],
  prey: ['marked', 'matched', 'smaller'],
  behaviours: ['hold', 'advance', 'seek', 'multiply', 'steal', 'flee', 'race'],
  setPieces: ['fall', 'guard'],
  elements: ['impact', 'pulse', 'sweep', 'zone', 'current', 'front', 'dark', 'shield'],
  traits: ['swift', 'fertile', 'armoured', 'keen', 'spined', 'symbiotic', 'farReaching', 'frugal'],
  journeyRules: ['fuse', 'lineage', 'pace'],
}

const families = Object.keys(ids)
const isFamily = (name: string): name is keyof Kinds => Object.hasOwn(kinds, name)
const loose: Kinds = kinds

await test('the registry holds ten tables, each whole: forty-five kinds by their ids', () => {
  assert.deepEqual(Object.keys(kinds), families)
  let held = 0
  for (const [family, table] of Object.entries(kinds)) {
    assert.deepEqual(Object.keys(table), Object.entries(ids).find(([name]) => name === family)?.[1], family)
    held += Object.keys(table).length
  }
  assert.equal(held, 45)
})

await test('each table is exported by its own name, and is the one the tables hold', () => {
  const exported: Record<string, unknown> = registry
  for (const family of families) assert.equal(exported[family], Object.entries(kinds).find(([name]) => name === family)?.[1], family)
})

await test('every kind is built, with its own numbers, or is the one stub', () => {
  for (const family of families) {
    if (!isFamily(family)) continue
    for (const [id, kind] of Object.entries(loose[family])) {
      if (kind.built) assert.equal(typeof kind.tuning, 'object', `${family} ${id}`)
      else assert.equal(kind, stub, `${family} ${id}`)
    }
  }
})

await test("the tuning holds the numbers of every kind, a stub's being none", () => {
  const gathered: Record<string, Record<string, object>> = tuning.kinds
  for (const family of families) {
    if (!isFamily(family)) continue
    for (const [id, kind] of Object.entries(loose[family])) {
      assert.deepEqual(gathered[family][id], kind.tuning, `${family} ${id}`)
      if (!kind.built) assert.deepEqual(gathered[family][id], {})
    }
  }
})

await test('the kinds still stubs are reported, by table', (t) => {
  let stubs = 0
  let built = 0
  for (const family of families) {
    if (!isFamily(family)) continue
    const waiting = Object.entries(loose[family]).filter(([, kind]) => !kind.built).map(([id]) => id)
    const done = Object.entries(loose[family]).filter(([, kind]) => kind.built).map(([id]) => id)
    stubs += waiting.length
    built += done.length
    t.diagnostic(`${family}: ${waiting.length > 0 ? `not built yet (${waiting.length}): ${waiting.join(' ')}` : 'all built'}${done.length > 0 ? `; built (${done.length}): ${done.join(' ')}` : ''}`)
  }
  t.diagnostic(`kinds not built yet, in all: ${stubs} of ${stubs + built}`)
  assert.equal(stubs + built, 45)
})
