import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Gate } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { moves } from './moves.ts'

// A gate of five at 20 along the strip, which the mass reaches two seconds in. It swings six across in eight
// seconds, so two seconds in it stands at the far right of its swing
const swinging: Gate = { kind: 'add', by: 5, s: 20, x: 0, width: 1, ways: { moves: { span: 6, period: 8 } } }

const start = (gate: Gate = swinging): Run => createRun(levelWith({ gates: [gate], pickups: [] }), { seed: 1 })

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

await test('a gate that moves swings across the strip about its place, in the time its level gives', () => {
  assert.deepEqual(moves.tuning, {})
  assert.deepEqual(tuning.kinds.gateWays.moves, {})
  const run = start({ ...swinging, s: 400 })
  const gate = run.world.gates[0]
  const seen: number[] = []
  for (let quarter = 0; quarter < 5; quarter++) {
    // The gates' phase places it by the time the tick began at
    drive(run, 1)
    seen.push(Math.round(gate.x * 1e4) / 1e4 + 0)
    drive(run, 119)
  }
  assert.deepEqual(seen, [0, 3, 0, -3, 0])
  assert.equal(gate.s, 400, 'and it keeps its place along the strip')
  let widest = 0
  for (let tick = 0; tick < 480; tick++) {
    drive(run, 1)
    widest = Math.max(widest, Math.abs(gate.x))
  }
  assert.ok(widest <= 3 && widest > 2.999, 'half its span to either side, and no further')
})

await test('a gate that moves is taken where it is, not where its level placed it', () => {
  // Down the middle line, where the level placed it: the gate has swung away
  const missed = start()
  drive(missed, 240)
  assert.equal(missed.count, 1)
  assert.equal(missed.world.gates[0].taken, false)
  // Steered to where it stands as the mass comes to it
  const met = start()
  drive(met, 240, 0.75)
  assert.equal(met.count, 6)
  let at = NaN
  met.cues.read(0, (kind, _s, x) => void (kind === 'gate' ? (at = x) : 0))
  assert.ok(Math.abs(at - 3) < 0.01, `it was taken at ${at}`)
})

await test('its faults: no span, no time, or a swing that leaves the strip', () => {
  const faults = (span: number, period: number, x = 0): readonly string[] => validateLevel(levelWith({ gates: [{ ...swinging, x, ways: { moves: { span, period } } }] }))
  assert.deepEqual(faults(6, 8), [])
  assert.deepEqual(faults(0, 8), ['Gate 0 moves across 0, which is not above 0.'])
  assert.deepEqual(faults(6, 0), ['Gate 0 moves once in 0 seconds, which is not above 0.'])
  // A gate one wide that swings six stands on a strip of eight, and one that swings eight does not
  assert.deepEqual(faults(7, 8), [])
  assert.deepEqual(faults(8, 8), ['Gate 0 moves off the strip.'])
  assert.deepEqual(faults(6, 8, 1), ['Gate 0 moves off the strip.'])
})
