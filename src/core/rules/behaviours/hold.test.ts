import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import { validateLevel } from '../level.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { hold } from './hold.ts'

await test('a body that holds stands where it was placed, whatever the mass does', () => {
  const level = levelWith({ gates: [], pickups: [], turn: { at: 100, to: 20 }, cast: { sentry: { kind: 'hold', strength: 2 } }, bodies: [{ cast: 'sentry', s: 60, x: 3, width: 0.84, count: 6, counted: true }] })
  assert.deepEqual(validateLevel(level), [])
  const run = createRun(level, { seed: 1, mass: 20 })
  const crowd = run.world.bodies
  const laid = [...crowd.s.subarray(0, 6), ...crowd.x.subarray(0, 6)]
  // Out past it, round the turn and back past it again
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.equal(crowd.count, 6)
  assert.deepEqual([...crowd.s.subarray(0, 6), ...crowd.x.subarray(0, 6)], laid)
  assert.deepEqual([...run.world.groups], [12, 60, 3])
})

await test('it has no number to tune', () => {
  assert.deepEqual(hold.tuning, {})
  assert.deepEqual(tuning.kinds.behaviours.hold, {})
})
