import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { JourneyRule } from '../journeyRules/journeyRule.ts'
import { stub } from '../kind.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import { createRun } from '../run.ts'

const open = levelWith({ gates: [], pickups: [] })

await test("each of the journey's rules acts in every tick, in the journey's order, with its own numbers", () => {
  const acted: string[] = []
  // Rules made here, under ids the registry holds: each notes the tick it acted in and the number it was handed
  const noting = (name: string, by: number): JourneyRule<unknown, { by: number }> => ({
    built: true,
    tuning: { by },
    fresh: () => null,
    parse: () => null,
    step(world, numbers, context) {
      acted.push(`${name} ${world.tick} ${numbers.by} ${context.dt === tickLength}`)
    },
  })
  const tables: Kinds = { ...kinds, journeyRules: { fuse: noting('first', 2), lineage: stub, pace: noting('second', 3) } }
  const run = createRun(open, { seed: 1, kinds: tables, rules: ['pace', 'lineage', 'fuse'] })
  run.advance(tickLength * 2, { steer: 0, pace: 0 })
  assert.deepEqual(acted, ['second 0 3 true', 'first 0 2 true', 'second 1 3 true', 'first 1 2 true'])
})

await test('a rule changes the world it is handed: one that sets the pace hurries the level', () => {
  const tables: Kinds = {
    ...kinds,
    journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => null, parse: () => null, step: (world) => void (world.pace = world.tick < 60 ? 1 : 3) } },
  }
  const run = createRun(open, { seed: 1, kinds: tables, rules: ['pace'] })
  for (let tick = 0; tick < 60; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  const first = run.world.centre.s
  for (let tick = 0; tick < 60; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
  assert.ok(Math.abs(first - 10) < 1e-6)
  // The step in which the pace changes was measured before it did, so one of the sixty is at the old pace
  assert.ok(Math.abs(run.world.centre.s - first - (59 * 30 + 10) / 60) < 1e-6)
  assert.ok(Math.abs(run.world.time - (60 + 59 * 3 + 1) / 60) < 1e-6, 'the world keeps its own seconds, which the pace scales')
})

await test('a rule with nothing to do each tick, a rule not built yet and a journey with no rules are passed over', () => {
  const tables: Kinds = { ...kinds, journeyRules: { fuse: { built: true, tuning: {}, fresh: () => null, parse: () => null }, lineage: stub, pace: stub } }
  for (const rules of [['fuse', 'lineage', 'pace'], []] as const) {
    const run = createRun(open, { seed: 1, kinds: tables, rules })
    for (let tick = 0; tick < 60; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
    assert.ok(Math.abs(run.world.centre.s - 10) < 1e-6)
    assert.equal(run.count, 1)
  }
})
