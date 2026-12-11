import assert from 'node:assert/strict'
import test from 'node:test'
import type { Blocker } from '../../rules/level.ts'
import type { BlockerState } from '../../rules/world.ts'
import { nearestBinding } from './binding.ts'

// Blockers made here, each as a level lays it, and each as a run left it
const rope: Blocker = { count: 360, s: 300, x: 3, width: 1, frees: { setPieces: [0] } }
const warden: Blocker = { count: 200, s: 6, x: -3, width: 1, frees: { setPieces: [1] }, rides: true, again: true }
const barricade: Blocker = { count: 12, s: 150, x: 2, width: 2, frees: { gates: [3] } }
const left = (count: number, broken = false): BlockerState => ({ state: new Float32Array(0), count, s: 0, x: 0, width: 1, broken, since: 0 })

await test('a binding hurt and not broken gives its count and its full count', () => {
  assert.deepEqual(nearestBinding([rope], [left(120)]), { count: 120, full: 360 })
  // A count left part-way through a unit is said whole, as a boss's is
  assert.deepEqual(nearestBinding([rope], [left(119.4)]), { count: 120, full: 360 })
})

await test('a binding whole, broken, or tied again and whole gives nothing, and so does a blocker that frees no set piece', () => {
  assert.equal(nearestBinding([rope], [left(360)]), null)
  assert.equal(nearestBinding([rope], [left(0, true)]), null)
  assert.equal(nearestBinding([warden], [left(200)]), null)
  assert.equal(nearestBinding([barricade], [left(5)]), null)
  assert.equal(nearestBinding(undefined, []), null)
  assert.equal(nearestBinding([], []), null)
})

await test('of two that are hurt, the one with the least share left is given', () => {
  // The rope has a third left, the warden a half: the rope came nearer
  assert.deepEqual(nearestBinding([warden, rope, barricade], [left(100), left(120), left(1)]), { count: 120, full: 360 })
  assert.deepEqual(nearestBinding([warden, rope], [left(20), left(300)]), { count: 20, full: 200 })
  // One broken is passed over for one that held
  assert.deepEqual(nearestBinding([rope, warden], [left(0, true), left(150)]), { count: 150, full: 200 })
})
