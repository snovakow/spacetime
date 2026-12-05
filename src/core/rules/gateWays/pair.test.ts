import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Gate } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { pair } from './pair.ts'

// A pair at 150, one each side of the strip, on a run back that passes the place twice; and a gate of the same
// place on the way that belongs to no pair
const left: Gate = { kind: 'add', by: 5, s: 150, x: -2.5, width: 3, ways: { pair: 0 } }
const right: Gate = { kind: 'add', by: 7, s: 150, x: 2.5, width: 3, ways: { pair: 0 } }
const start = (gates: readonly Gate[] = [left, right]): Run => createRun(levelWith({ gates, pickups: [], turn: { at: 300, to: 100 } }), { seed: 1 })

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function gains(run: Run): number[][] {
  const taken: number[][] = []
  run.cues.read(0, (kind, s, x, amount) => void (kind === 'gate' ? taken.push([s, x, amount]) : 0))
  return taken
}

await test('only one of a pair can be taken: taking it on the way out takes the other with it', () => {
  assert.deepEqual(pair.tuning, {})
  assert.deepEqual(tuning.kinds.gateWays.pair, {})
  const run = start()
  while (run.world.heading === 1) drive(run, 1, -0.625)
  assert.equal(run.count, 6)
  assert.deepEqual(run.world.gates.map((gate) => gate.taken), [true, true])
  // Back along the other side, over where its twin stands
  while (!run.result) drive(run, 1, 0.625)
  assert.equal(run.result.count, 6)
  assert.deepEqual(gains(run), [[150, -2.5, 5]])
})

await test('a pair passed between on the way out is still a pair on the way back', () => {
  const run = start()
  while (run.world.heading === 1) drive(run, 1, 0)
  assert.equal(run.count, 1)
  assert.deepEqual(run.world.gates.map((gate) => gate.taken), [false, false])
  while (run.world.centre.s > 140) drive(run, 1, 0.625)
  assert.equal(run.count, 8)
  assert.deepEqual(run.world.gates.map((gate) => gate.taken), [true, true])
  // And across to the other, which gives nothing
  while (!run.result) drive(run, 1, -0.625)
  assert.equal(run.result.count, 8)
})

await test('gates that share a number are one pair, however many, and other gates are left as they are', () => {
  const third: Gate = { kind: 'add', by: 9, s: 250, x: 0, width: 2, ways: { pair: 0 } }
  const other: Gate[] = [
    { kind: 'add', by: 2, s: 200, x: -2.5, width: 3, ways: { pair: 1 } },
    { kind: 'add', by: 3, s: 200, x: 2.5, width: 3, ways: { pair: 1 } },
  ]
  const plain: Gate = { kind: 'add', by: 4, s: 220, x: -2.5, width: 3 }
  const run = start([left, right, third, ...other, plain])
  while (!run.result) drive(run, 1, -0.625)
  // The left of the first pair has taken its two fellows, and the left of the second its one
  assert.deepEqual(run.world.gates.map((gate) => gate.taken), [true, true, true, true, true, true])
  assert.deepEqual(gains(run), [[150, -2.5, 5], [200, -2.5, 2], [220, -2.5, 4]])
})

await test('its faults: a number that is no whole number from nothing, or that no other gate shares', () => {
  const faults = (first: number, second: number): readonly string[] => validateLevel(levelWith({ gates: [{ ...left, ways: { pair: first } }, { ...right, ways: { pair: second } }], pickups: [], turn: { at: 300, to: 100 } }))
  assert.deepEqual(faults(0, 0), [])
  assert.deepEqual(faults(3, 3), [])
  assert.deepEqual(faults(0, 1), ['Gate 0 is of pair 0, which holds no other gate.', 'Gate 1 is of pair 1, which holds no other gate.'])
  assert.deepEqual(faults(1.5, 1.5), ['Gate 0 is of pair 1.5, which is no whole number from 0.', 'Gate 1 is of pair 1.5, which is no whole number from 0.'])
  assert.deepEqual(faults(-1, -1), ['Gate 0 is of pair -1, which is no whole number from 0.', 'Gate 1 is of pair -1, which is no whole number from 0.'])
})
