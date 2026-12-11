import assert from 'node:assert/strict'
import test from 'node:test'
import type { Carried } from '../../../core/index.ts'
import { checkLevel, createRun, isBuilt, tickLength, validateGame } from '../../../core/index.ts'
import { journey } from './journey.ts'

// Evolution's levels played as the journey plays them: in order, each under the journey's rules and started with
// what the built level before it carried on. Nothing here names a level, so the test stands as levels are built,
// and holds while none is

await test("the journey's folder is its id, and it validates alone", () => {
  assert.equal(journey.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(journey.name, 'Evolution')
  assert.deepEqual(validateGame({ id: 'evolution-alone', title: 'Evolution alone', journeys: [journey] }), [])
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

await test('it stands on dates from 13.8 billion years ago and on without end, with God as its horizon', () => {
  assert.equal(journey.along, 'date')
  assert.deepEqual(journey.span, { from: -13.8e9, to: null, home: 0 })
  assert.deepEqual(
    journey.rungs?.map((rung) => rung.name),
    ['Dawn', 'Forge', 'Soup', 'Bloom', 'Tooth', 'Hand', 'Wall', 'Engine', 'Next', 'God'],
  )
  const horizons = journey.rungs?.filter((rung) => 'horizon' in rung) ?? []
  assert.deepEqual(horizons.map((rung) => rung.id), ['god'])
  assert.equal(journey.rungs?.at(-1)?.id, 'god')
  for (const rung of journey.rungs ?? []) if (!('horizon' in rung)) assert.ok(rung.from < rung.to, rung.id)
  // Its ending stands on that rung, and plays after Second Genesis
  assert.equal(journey.ending?.rung, 'god')
  assert.equal(journey.ending?.opensAfter, 'second-genesis')
})

await test('its three dates to come each have a source, and stand where the map places them past the lens', () => {
  assert.deepEqual(
    journey.marks?.map((mark) => [mark.id, mark.at]),
    [
      ['death-of-the-sun', 5e9],
      ['last-star', 1e14],
      ['last-black-hole', 1e100],
    ],
  )
  for (const mark of journey.marks ?? []) assert.ok(mark.source !== undefined && mark.source.length > 0, mark.id)
  // Past a lens that reaches a century on, a screen for each power of ten of years: the death of the Sun in the
  // eighth screen, the last star at the end of the twelfth and the last black hole at the end of the ninety-eighth
  const screen = (years: number): number => Math.log10(years) - 2
  const [sun, star, hole] = journey.marks ?? []
  assert.ok(screen(sun.at) > 7 && screen(sun.at) < 8)
  assert.equal(screen(star.at), 12)
  assert.equal(screen(hole.at), 98)
})

await test('its levels stand where the map is read: 9.6 billion years apart, then 5.6 powers back and 2 on', () => {
  const [firstLight, rnaWorld, firekeepers, secondGenesis] = journey.levels
  const date = (level: (typeof journey.levels)[number]): number => level.place?.date ?? Number.NaN
  assert.ok(Math.abs(date(rnaWorld) - date(firstLight) - 9.6e9) < 1)
  assert.equal(Math.round(Math.log10(-date(firekeepers)) * 10) / 10, 5.6)
  assert.equal(Math.log10(date(secondGenesis)), 2)
})

await test('between two levels a counter runs through the years that pass, for four seconds', () => {
  assert.deepEqual(journey.passage, { along: 'date', steps: [{ ticks: 240, beats: [{ kind: 'count', by: 'years' }] }] })
})
