import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { Element } from '../elements/element.ts'
import { levelWith } from '../fixture.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { elements } from './elements.ts'

// An element made here that counts the ticks it is stepped in, in its first number, and the world's seconds it
// was first stepped at, in its second
const tally: Element = {
  built: true,
  tuning: {},
  footprint: 'area',
  step(world, hazard) {
    const state = world.hazards[hazard].state
    if (state[0] === 0) state[1] = world.time
    state[0] += 1
  },
}
// An element made here that warns for ten ticks, strikes for five and then waits to come again, as an impact that
// comes again does, counting in its first number each tick it is stepped in
const cycle: Element = {
  built: true,
  tuning: {},
  footprint: 'ring',
  step(world, hazard) {
    const state = world.hazards[hazard]
    state.state[0] += 1
    const held = world.tick - state.since
    if (state.stage === 'waiting') {
      state.stage = 'warning'
      state.since = world.tick
    } else if (state.stage === 'warning' && held >= 10) {
      state.stage = 'striking'
      state.since = world.tick
    } else if (state.stage === 'striking' && held >= 5) {
      state.stage = 'waiting'
      state.since = world.tick
    }
  },
}
const tables: Kinds = { ...kinds, elements: { ...kinds.elements, tally, cycle } }

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

await test('the phase holds the neutral drain', () => {
  assert.deepEqual(elements.tuning, { drain: 1 })
  assert.deepEqual(tuning.phases.elements, { drain: 1 })
})

await test('a hazard the level places that waits is stepped every tick while its window is open, and only then', () => {
  const run = createRun(levelWith({ gates: [], pickups: [], hazards: [{ kind: 'tally' }, { kind: 'tally', open: { from: 1, to: 2.5 } }] }), { seed: 1, kinds: tables })
  drive(run, 240)
  const [always, windowed] = run.world.hazards
  assert.equal(always.state[0], 240)
  // A second and a half, give or take the tick the sum of the world's seconds lands on
  assert.ok(Math.abs(windowed.state[0] - 90) <= 1, `stepped in ${windowed.state[0]} ticks`)
  assert.ok(windowed.state[1] >= 1 - 1e-6 && windowed.state[1] < 1 + tickLength)
})

await test('a hazard its window leaves warning is stepped on to its end, and begins nothing after', () => {
  const run = createRun(levelWith({ gates: [], pickups: [], hazards: [{ kind: 'cycle', open: { from: 0, to: 0.11 } }] }), { seed: 1, kinds: tables })
  drive(run, 120)
  const [hazard] = run.world.hazards
  // Warned of in tick 0, while its window was open; its window shut in tick 7, and it struck in tick 10 all the
  // same, and was waiting again in tick 15: sixteen ticks stepped, and none after, though it would come again
  assert.deepEqual([hazard.stage, hazard.since, hazard.state[0]], ['waiting', 15, 16])
})

await test("a boss's attack is stepped only while the boss has it under way", () => {
  const run = createRun(levelWith({ gates: [], pickups: [], bosses: [{ s: 400, x: 0, health: 10, toll: 0, attacks: [{ kind: 'tally' }] }] }), { seed: 1, kinds: tables })
  const boss = run.world.boss
  assert.ok(boss)
  // Out of range, nothing is begun and nothing is stepped
  drive(run, 60)
  assert.equal(run.world.hazards[0].state[0], 0)
  // Set under way by hand: stepped from the next tick, until it is no longer under way
  boss.attack = 0
  boss.since = run.tick
  run.world.hazards[0].stage = 'warning'
  drive(run, 30)
  boss.attack = -1
  drive(run, 30)
  assert.equal(run.world.hazards[0].state[0], 30)
})
