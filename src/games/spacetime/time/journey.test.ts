import assert from 'node:assert/strict'
import test from 'node:test'
import type { Carried } from '../../../core/index.ts'
import { checkLevel, createRun, isBuilt, tickLength, validateGame } from '../../../core/index.ts'
import { journey } from './journey.ts'

// Time's levels played as the journey plays them: in order, each under the journey's rules and started with
// what the built level before it carried on. Nothing here names a level, so the test stands as levels are built,
// and holds while none is

await test("the journey's folder is its id, and it validates alone", () => {
  assert.equal(journey.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(journey.name, 'Time')
  assert.deepEqual(validateGame({ id: 'time-alone', title: 'Time alone', journeys: [journey] }), [])
})

await test('it holds four levels, each entered by name and place, whether built or not', () => {
  assert.equal(journey.levels.length, 4)
  for (const level of journey.levels) assert.ok(level.name !== '' && level.place !== undefined, level.id)
})

await test("each built level passes the checks every level shares, under the journey's rules", (t) => {
  let carried: Carried | undefined
  for (const level of journey.levels.filter(isBuilt)) {
    assert.deepEqual(checkLevel(level, { rules: journey.rules, carried }), [], level.id)
    // What the pilot's run carries on is what the next level starts with
    const run = createRun(level, { seed: 1, pilot: true, rules: journey.rules, carried })
    while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
    t.diagnostic(`${level.id} under ${journey.rules.join(', ')}: the pilot's run on seed 1 ends on ${run.result.count}, ${run.result.stars} stars`)
    carried = run.carry(null)
  }
})

await test('its ladder runs from 10⁻²⁷ s to 10¹⁸ s from a second, with a hand at every power, and a level at sixty of its seconds', () => {
  assert.equal(journey.along, 'clock')
  assert.deepEqual(journey.span, { from: 1e-27, to: 1e18, home: 1 })
  assert.equal(journey.levelSpan, 60)
  assert.equal(journey.hands, true)
  assert.deepEqual(
    journey.rungs?.map((rung) => rung.name),
    ['Instant', 'Light', 'Spark', 'Blink', 'Beat', 'Day', 'Year', 'Life', 'Age', 'Epoch', 'Deep Time'],
  )
  for (const rung of journey.rungs ?? []) if (!('horizon' in rung)) assert.ok(rung.from < rung.to && rung.from >= 1e-27 && rung.to <= 1e18, rung.id)
  // Each of its levels stands on its ladder, on the rung named for the span it shows
  const rungOf = (at: number): string[] => (journey.rungs ?? []).flatMap((rung) => ('horizon' in rung || at < rung.from || at > rung.to ? [] : [rung.id]))
  assert.deepEqual(
    journey.levels.map((level) => rungOf((level.place?.clock ?? 0) * 60)),
    [['light'], ['blink'], ['year'], ['deep-time']],
  )
})

await test('every mark and each end of the body’s stretch has a source, in order up the ladder', () => {
  const marks = journey.marks ?? []
  assert.deepEqual(
    marks.map((mark) => mark.id),
    ['solidity', 'colour', 'warmth', 'tone', 'heartbeat', 'lifetime', 'galaxy', 'universe'],
  )
  for (const mark of marks) {
    assert.ok(mark.source !== undefined && mark.source.length > 0, mark.id)
    assert.ok(mark.at > 1e-27 && mark.at < 1e18, mark.id)
  }
  for (let place = 1; place < marks.length; place++) assert.ok(marks[place].at > marks[place - 1].at, marks[place].id)
  // Each to the order of magnitude its source gives
  const power = (id: string): number => Math.round(Math.log10(marks.find((mark) => mark.id === id)?.at ?? Number.NaN) * 10) / 10
  assert.deepEqual(['solidity', 'colour', 'warmth', 'tone', 'heartbeat', 'lifetime', 'galaxy', 'universe'].map(power), [-15.8, -14.7, -13, -2.6, 0, 9.4, 15.9, 17.6])

  const [body] = journey.stretches ?? []
  assert.equal(journey.stretches?.length, 1)
  assert.ok(body.fromSource && body.toSource)
  assert.ok(Math.abs(body.from - 1 / 60) < 1e-12)
  assert.equal(body.to, marks.find((mark) => mark.id === 'lifetime')?.at)
  // The four marks of what a body feels stand below the stretch, and the rest within it or above
  for (const id of ['solidity', 'colour', 'warmth', 'tone']) assert.ok((marks.find((mark) => mark.id === id)?.at ?? 1) < body.from, id)
})

await test('its dials read a heartbeat, a lifetime and a turn of the galaxy at the clock, and its passage changes gear', () => {
  assert.deepEqual(journey.dials, { clock: 'clock', marks: ['heartbeat', 'lifetime', 'galaxy'] })
  assert.deepEqual(journey.passage, { along: 'clock', steps: [{ beats: [{ kind: 'regear' }] }] })
})
