import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { pulse } from './pulse.ts'

const start = (hazards: NonNullable<Play['hazards']>): Run => createRun(levelWith({ gates: [], pickups: [], hazards }), { seed: 1 })

// The flow as each tick leaves it, for this many ticks, and how far the mass has come by the end
function flows(run: Run, ticks: number): number[] {
  const seen: number[] = []
  for (let tick = 0; tick < ticks; tick++) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    seen.push(run.world.flow)
  }
  return seen
}

// The ticks at whose end the flow stood off 1: the first of them and the last, and how many there were
function moved(seen: readonly number[]): [first: number, last: number, count: number] {
  const off = seen.flatMap((flow, tick) => (flow === 1 ? [] : [tick]))
  return [off[0] ?? -1, off.at(-1) ?? -1, off.length]
}

await test('a pulse has no footprint, and its numbers are its own', () => {
  assert.equal(pulse.footprint, 'none')
  assert.deepEqual(pulse.tuning, { surge: 1.5, lasts: 0.5 })
  assert.deepEqual(tuning.kinds.elements.pulse, pulse.tuning)
})

await test('a pulse moves the flow for its length and no longer', () => {
  const run = start([{ kind: 'pulse', surge: 2, lasts: 0.5, open: { from: 1, to: 20 } }])
  const seen = flows(run, 60 * 4)
  // The window opens as tick 60 begins, where the pulse stands at its start, the flow still 1. Its length is
  // thirty ticks: the flow is off 1 from tick 61 to tick 89, and at 1 exactly from tick 90 on
  assert.deepEqual(moved(seen), [61, 89, 29])
  assert.ok(seen.slice(90).every((flow) => flow === 1))
  // It swells to its surge at the middle of its length and falls back, the same on the way down as on the way up
  assert.ok(Math.abs(seen[75] - 2) < 1e-6, `at its middle the flow is ${seen[75]}`)
  for (let off = 1; off < 15; off++) {
    assert.ok(seen[75 - off] > seen[75 - off - 1] || off === 14, 'it swells')
    assert.ok(Math.abs(seen[75 - off] - seen[75 + off]) < 1e-4, 'and falls as it swelled')
  }
  assert.equal(run.world.hazards[0].stage, 'done')
})

await test('the mass is carried further by a pulse, by the flow over its length and by nothing after', () => {
  const still = start([])
  const pulsed = start([{ kind: 'pulse', surge: 2, lasts: 0.5, open: { from: 1, to: 20 } }])
  flows(still, 60)
  flows(pulsed, 60)
  assert.equal(pulsed.world.centre.s, still.world.centre.s, 'nothing before it begins')
  // The swell is a sine squared, whose mean is a half: half a second at a mean of one and a half times the
  // speed of ten carries the mass two and a half units further
  flows(still, 60)
  flows(pulsed, 60)
  const ahead = pulsed.world.centre.s - still.world.centre.s
  assert.ok(Math.abs(ahead - 2.5) < 0.01, `it is ${ahead} ahead`)
  flows(still, 120)
  flows(pulsed, 120)
  assert.ok(Math.abs(pulsed.world.centre.s - still.world.centre.s - ahead) < 1e-4, 'and no further ahead two seconds on')
})

await test('a pulse with no window begins with the level, and one that comes again does so on its beat while its window is open', () => {
  const first = flows(start([{ kind: 'pulse' }]), 60)
  assert.deepEqual(moved(first), [1, 29, 29])

  const beat = start([{ kind: 'pulse', lasts: 0.25, every: 1, open: { from: 0, to: 2.5 } }])
  const seen = flows(beat, 60 * 5)
  const begins = seen.flatMap((flow, tick) => (flow !== 1 && seen[tick - 1] === 1 ? [tick] : []))
  // At 0, 1 and 2 seconds, and not at 3, the window having shut
  assert.deepEqual(begins, [1, 61, 121])
  assert.ok(seen.slice(135).every((flow) => flow === 1))
  assert.equal(beat.world.hazards[0].stage, 'waiting')
})

await test('a pulse that its window shuts on runs to its end, and leaves the flow at 1', () => {
  const run = start([{ kind: 'pulse', lasts: 1, open: { from: 0, to: 0.5 } }])
  const seen = flows(run, 120)
  assert.deepEqual(moved(seen), [1, 59, 59])
  assert.equal(run.world.flow, 1)
})

await test('validation refuses a surge, a length or a beat that is not above nothing, and a beat shorter than the pulse', () => {
  const faults = (hazard: NonNullable<Play['hazards']>[number]): readonly string[] => validateLevel(levelWith({ hazards: [hazard] }))
  assert.deepEqual(faults({ kind: 'pulse', surge: 0.5, lasts: 0.4, every: 0.4 }), [])
  assert.deepEqual(faults({ kind: 'pulse', surge: 0 }), ["A pulse's surge, 0, is not above 0."])
  assert.deepEqual(faults({ kind: 'pulse', lasts: 0 }), ['A pulse lasts 0 seconds, which is not above 0.'])
  assert.deepEqual(faults({ kind: 'pulse', every: -1 }), ['A pulse comes again every -1 seconds, which is not above 0.'])
  assert.deepEqual(faults({ kind: 'pulse', lasts: 2, every: 1 }), ['A pulse comes again every 1 seconds, sooner than the 2 it lasts.'])
})
