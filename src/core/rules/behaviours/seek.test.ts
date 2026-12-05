import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { seek } from './seek.ts'

const start = (more: Partial<Play>): Run => createRun(levelWith({ gates: [], pickups: [], ...more }), { seed: 1 })

// One tick, and how far each body went in it, with how much of that was towards where the centre then stood
function stepped(run: Run): { went: number; towards: number }[] {
  const crowd = run.world.bodies
  run.advance(tickLength, { steer: 0, pace: 0 })
  const moves: { went: number; towards: number }[] = []
  for (let row = 0; row < crowd.count; row++) {
    const ds = crowd.s[row] - crowd.lastS[row]
    const dx = crowd.x[row] - crowd.lastX[row]
    const toS = run.world.centre.s - crowd.lastS[row]
    const toX = run.world.centre.x - crowd.lastX[row]
    moves.push({ went: Math.hypot(ds, dx), towards: (ds * toS + dx * toX) / Math.hypot(toS, toX) })
  }
  return moves
}

await test('a body that seeks makes straight for the centre of the mass, each at a speed of its own about the kind\'s', () => {
  assert.deepEqual(seek.tuning, { speed: 11, spread: 0.1 })
  assert.deepEqual(tuning.kinds.behaviours.seek, seek.tuning)
  // Five that stand well apart, so that none pushes another
  const run = start({ cast: { hound: { kind: 'seek', strength: 1 } }, bodies: [100, 150, 200, 250, 300].map((s, at) => ({ cast: 'hound', s, x: at - 2, width: 0.1, count: 1 })) })
  const speeds = new Set<number>()
  for (let tick = 0; tick < 120; tick++) {
    stepped(run).forEach((move, row) => {
      // Its own phase of motion sets where it falls between a tenth slower and a tenth faster
      const own = 11 * (1 + 0.1 * (2 * run.world.bodies.phase[row] - 1))
      assert.ok(Math.abs(move.went - own * tickLength) < 1e-4, `body ${row} went ${move.went} in tick ${tick}`)
      assert.ok(Math.abs(move.towards - move.went) < 1e-4, 'and all of it towards the centre')
      if (tick === 0) speeds.add(Math.round(own * 100))
    })
  }
  assert.equal(speeds.size, 5, 'so a crowd of them strings out as it runs')
  assert.ok([...speeds].every((speed) => speed >= 990 && speed <= 1210))
})

await test("the level's own speed stands in for the kind's", () => {
  const run = start({ cast: { hound: { kind: 'seek', strength: 1, speed: 20 } }, bodies: [{ cast: 'hound', s: 200, x: 0, width: 0.1, count: 1 }] })
  // The first body spawned has the least phase, and so is the slowest: a tenth under the speed
  assert.ok(Math.abs(stepped(run)[0].went - 18 * tickLength) < 1e-4)
})

await test('it follows the mass wherever the mass goes: up the strip after it, and back down once it has turned and passed', () => {
  const run = start({ turn: { at: 60, to: 10 }, cast: { hound: { kind: 'seek', strength: 1, speed: 5 } }, bodies: [{ cast: 'hound', s: 30, x: 2, width: 0.1, count: 1 }] })
  const crowd = run.world.bodies
  const ways: number[] = []
  while (!run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    const off = run.world.centre.s - crowd.lastS[0]
    if (Math.abs(off) < 0.5) continue
    assert.equal(Math.sign(crowd.s[0] - crowd.lastS[0]), Math.sign(off), `in tick ${run.tick} the centre is ${off} off, and it went ${crowd.s[0] - crowd.lastS[0]}`)
    if (ways.at(-1) !== Math.sign(off)) ways.push(Math.sign(off))
  }
  // Down to meet the mass, up after it once it is past, and down again after it once it has turned and come by
  assert.deepEqual(ways, [-1, 1, -1])
  assert.ok(Math.abs(crowd.x[0]) < 0.1, 'and it has come onto the line of the centre')
})

await test('a body that has reached the centre stands on it', () => {
  // A level so slow that its mass is all but still, and a body laid beside it
  const run = start({ speed: 0.0001, cast: { hound: { kind: 'seek', strength: 1 } }, bodies: [{ cast: 'hound', s: 1, x: 0, width: 0.1, count: 1 }] })
  for (let tick = 0; tick < 60; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(Math.abs(run.world.bodies.s[0] - run.world.centre.s) < 1e-4)
  assert.equal(run.world.bodies.x[0], 0)
})

await test('a speed that is not above nothing is a fault', () => {
  const faults = (speed: number): readonly string[] => validateLevel(levelWith({ cast: { hound: { kind: 'seek', strength: 1, speed } } }))
  assert.deepEqual(faults(0), ['A body that seeks does so at 0, which is not above 0.'])
  assert.deepEqual(faults(14), [])
})
