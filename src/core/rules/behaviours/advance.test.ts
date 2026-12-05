import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { advance } from './advance.ts'

const start = (more: Partial<Play>): Run => createRun(levelWith({ gates: [], pickups: [], ...more }), { seed: 1 })

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

// A place is kept as a single-precision number, so sixty small steps a second leave it a little off the sum
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01

await test('a body that advances walks towards the near end at its speed, and keeps its line', () => {
  assert.deepEqual(advance.tuning, { speed: 3 })
  assert.deepEqual(tuning.kinds.behaviours.advance, advance.tuning)
  const run = start({
    cast: { soldier: { kind: 'advance', strength: 1 }, runner: { kind: 'advance', strength: 1, speed: 5 } },
    bodies: [
      { cast: 'soldier', s: 300, x: 3, width: 0.1, count: 1 },
      { cast: 'runner', s: 400, x: -3, width: 0.1, count: 1 },
    ],
  })
  const crowd = run.world.bodies
  for (let second = 1; second <= 5; second++) {
    drive(run, 60)
    assert.ok(near(crowd.s[0], 300 - 3 * second), `after ${second} seconds, at its own speed, it stands at ${crowd.s[0]}`)
    assert.ok(near(crowd.s[1], 400 - 5 * second), `and at the level's, at ${crowd.s[1]}`)
  }
  assert.deepEqual([crowd.x[0], crowd.x[1]], [3, -3])
})

await test('it walks the same way whichever way the mass is heading, so it follows a mass that has turned', () => {
  const run = start({ turn: { at: 60, to: 10 }, cast: { soldier: { kind: 'advance', strength: 1 } }, bodies: [{ cast: 'soldier', s: 200, x: 3, width: 0.1, count: 1 }] })
  const crowd = run.world.bodies
  while (run.world.heading === 1) drive(run, 1)
  const turned = run.tick
  assert.ok(near(crowd.s[0], 200 - 3 * turned * tickLength))
  drive(run, 120)
  assert.equal(run.world.heading, -1)
  assert.ok(near(crowd.s[0], 200 - 3 * (turned + 120) * tickLength), 'after the turn it walks on as before, after the mass')
})

await test('a speed that is not above nothing is a fault', () => {
  const faults = (speed: number): readonly string[] => validateLevel(levelWith({ cast: { soldier: { kind: 'advance', strength: 1, speed } } }))
  assert.deepEqual(faults(0), ['A body that advances does so at 0, which is not above 0.'])
  assert.deepEqual(faults(-2), ['A body that advances does so at -2, which is not above 0.'])
  assert.deepEqual(faults(4), [])
})
