import assert from 'node:assert/strict'
import test from 'node:test'
import type { Carried } from '../../../core/index.ts'
import { checkLevel, createRun, isBuilt, tickLength, validateGame } from '../../../core/index.ts'
import { journey } from './journey.ts'

// Space's levels played as the journey plays them: in order, each under the journey's rules and started with
// what the built level before it carried on. Nothing here names a level, so the test stands as levels are added

await test("the journey's folder is its id, and it validates alone", () => {
  assert.equal(journey.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(journey.name, 'Space')
  assert.deepEqual(validateGame({ id: 'space-alone', title: 'Space alone', journeys: [journey] }), [])
})

await test("each built level passes the checks every level shares, under the journey's rules", (t) => {
  const built = journey.levels.filter(isBuilt)
  assert.ok(built.length > 0, 'the journey has a level to play')
  let carried: Carried | undefined
  for (const level of built) {
    assert.deepEqual(checkLevel(level, { rules: journey.rules, carried }), [], level.id)
    // What the pilot's run carries on is what the next level starts with
    const run = createRun(level, { seed: 1, pilot: true, rules: journey.rules, carried })
    while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
    t.diagnostic(`${level.id} under ${journey.rules.join(', ')}: the pilot's run on seed 1 ends on ${run.result.count}, ${run.result.stars} stars`)
    carried = run.carry(null)
  }
})
