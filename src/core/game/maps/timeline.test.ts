import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel } from '../../rules/fixture.ts'
import { defineJourney } from '../journey.ts'
import type { Idea, Manifest } from '../manifest.ts'
import type { TimelineLayout, TimelineSpec } from './timeline.ts'
import { screenOf, timeline } from './timeline.ts'

// A timeline made here: a screen a billion years, a lens over the last ten million years that reaches a century
// on, and a journey that begins 13.8 billion years back and has no end
const spec: TimelineSpec = { perScreen: 1e9, lens: { from: -1e7, to: 100, screens: 1 }, beyond: 'powers' }
const long = defineJourney({
  id: 'long',
  name: 'Long',
  rules: [],
  along: 'date',
  span: { from: -13.8e9, to: null, home: 0 },
  levels: [
    { ...fixtureLevel, id: 'early', name: 'Early', place: { date: -13.6e9 } },
    { id: 'middle', name: 'Middle', place: { date: -4e9 } },
    { ...fixtureLevel, id: 'late', name: 'Late', place: { date: -4e5 } },
    { id: 'soon', name: 'Soon', place: { date: 100 } },
    { id: 'nowhere', name: 'Nowhere' },
  ],
  rungs: [
    { id: 'dawn', name: 'Dawn', from: -13.8e9, to: -13e9 },
    { id: 'hand', name: 'Hand', from: -3e6, to: -1e4 },
    { id: 'last', name: 'Last', horizon: true },
  ],
  marks: [
    { id: 'sun', name: 'The Sun dies', at: 5e9, source: 'A page read' },
    { id: 'star', name: 'The last star', at: 1e14, source: 'A page read', line: 'The era of stars ends' },
    { id: 'hole', name: 'The last black hole', at: 1e100, source: 'A page read' },
    { id: 'guess', name: 'A guess', at: 1e50 },
  ],
})
const idea: Idea = { id: 'long', name: 'Long', journeys: ['long'], map: { kind: 'timeline', ...spec } }
const game: Manifest = { id: 'made-here-2', title: 'Made here', ideas: [idea], journeys: [long] }

const screen = 844
const laid = (at: number, span = screen): TimelineLayout => timeline.layout(spec, [long], { at, span, tick: 0 })
const near = (value: number, wanted: number, within = 1e-6): void => assert.ok(Math.abs(value - wanted) <= within, `${value} is not within ${within} of ${wanted}`)
const one = <Item extends { id: string }>(items: readonly Item[], id: string): Item => {
  const found = items.find((item) => item.id === id)
  assert.ok(found, `nothing in view is '${id}'`)
  return found
}

await test('a timeline at a screen a billion years begins 13.8 screens before today', () => {
  near(screenOf(spec, -13.8e9), -13.8)
  near(screenOf(spec, -4e9), -4)
  // Wherever the view stands, and however long it is
  for (const span of [844, 390]) {
    for (const at of [-13.3, -6, 0.5, 40]) {
      const layout = laid(at, span)
      near((layout.lens.from - layout.start) / span, 13.8, 1e-9)
    }
  }
  // At the least the view may stand at, the beginning is at its trailing edge
  const first = laid(-13.3)
  near(first.least, -13.3)
  near(first.start, 0)
  // Two levels 9.6 billion years apart stand 9.6 screens apart
  near(screenOf(spec, -4e9) - screenOf(spec, -13.6e9), 9.6)
  near(one(laid(-13.5).levels, 'early').at, (0.2 + 0.2) * screen)
  near(one(laid(-4).levels, 'middle').at, screen / 2)
})

await test('under its lens seven powers back and two on have one width each', () => {
  const layout = laid(0.5)
  const width = screen / 9
  // The lens is the whole view, and its ten lines stand a ninth of a screen apart
  near(layout.lens.from, 0)
  near(layout.lens.to, screen)
  assert.equal(layout.lines.length, 10)
  layout.lines.forEach((line, place) => near(line.at, place * width, 1e-9))
  assert.deepEqual(layout.lines.map((line) => line.power), [7, 6, 5, 4, 3, 2, 1, 0, 1, 2])
  assert.deepEqual(layout.lines.map((line) => line.back), [true, true, true, true, true, true, true, false, false, false])
  assert.ok(layout.lines.every((line) => line.years === null))
  // Today stands seven of the nine widths along, as does any date within a year of it
  near(layout.today, 7 * width, 1e-9)
  near(screenOf(spec, 0), 7 / 9)
  near(screenOf(spec, -0.5), 7 / 9)
  near(screenOf(spec, 0.2), 7 / 9)
  // Each power of ten of years from today stands a width further from it, back and on
  for (let power = 0; power <= 7; power++) near(screenOf(spec, -(10 ** power)), (7 - power) / 9)
  for (let power = 0; power <= 2; power++) near(screenOf(spec, 10 ** power), (7 + power) / 9)
  // A level 400,000 years back stands 5.6 powers back from today, and one a century on two powers on
  near((layout.today - one(layout.levels, 'late').at) / width, 5.602, 0.0005)
  near((one(layout.levels, 'soon').at - layout.today) / width, 2, 1e-9)
  // Just outside the lens the true scale takes up again, a hundredth of a screen before today
  near(screenOf(spec, -1.0000001e7), -0.010000001, 1e-9)
})

await test('past the lens a screen is a power of ten of years', () => {
  // The first screen past the lens runs from a century to a thousand years
  near(screenOf(spec, 100), 1)
  near(screenOf(spec, 1000), 2)
  // So a mark five billion years on stands in the eighth screen past the lens, one at 10¹⁴ years at the end of
  // the twelfth and one at 10¹⁰⁰ at the end of the ninety-eighth
  const past = (years: number): number => screenOf(spec, years) - spec.lens.screens
  near(past(5e9), 7.699, 0.0005)
  assert.ok(past(5e9) > 7 && past(5e9) < 8)
  near(past(1e14), 12, 1e-9)
  near(past(1e100), 98, 1e-9)
  // In pixels, in a view that stands with each at its middle
  near(one(laid(8.699).marks, 'sun').at, screen / 2, 0.5)
  near(one(laid(13).marks, 'star').at, screen / 2, 1e-6)
  near(one(laid(99).marks, 'hole').at, screen / 2, 1e-6)
  assert.equal(one(laid(13).marks, 'star').line, 'The era of stars ends')
  // There a line is kept as its power of ten, and counts no years
  assert.deepEqual(laid(99).lines.map((line) => [line.power, line.years, line.back, line.edge]), [[100, null, false, true]])
  assert.deepEqual(laid(98.9).lines.map((line) => line.power), [100])
  assert.deepEqual(laid(400.5).lines.map((line) => line.power), [401, 402])
  near(laid(99).lines[0].at, screen / 2, 1e-6)
})

await test('a horizon keeps one distance from the leading edge, wherever the view stands', () => {
  for (const span of [844, 390]) {
    const edges = [-13.3, -4, 0.5, 13, 99, 1000].map((at) => laid(at, span).horizon)
    for (const horizon of edges) {
      assert.ok(horizon)
      assert.deepEqual([horizon.id, horizon.name], ['last', 'Last'])
      near(horizon.fromEdge, span * 0.14, 1e-9)
      near(horizon.at, span - horizon.fromEdge, 1e-9)
    }
  }
  // A journey with none has none
  assert.equal(timeline.layout(spec, [{ ...long, rungs: [] }], { at: 0, span: screen, tick: 0 }).horizon, null)
})

await test('only what is in view is laid out, and a view far on is laid out as one at the beginning is', () => {
  // On the true scale a line stands at every tenth of a screen, and counts its years
  const early = laid(-13.3)
  assert.equal(early.lines.length, 11)
  assert.deepEqual(early.lines.map((line) => (line.years === null ? null : Math.round(line.years / 1e8))), [-138, -137, -136, -135, -134, -133, -132, -131, -130, -129, -128])
  assert.deepEqual(early.lines.filter((line) => line.edge).map((line) => line.years), [-13e9])
  assert.ok(early.lines.every((line) => line.power === null && line.at >= 0 && line.at <= screen))
  assert.deepEqual(early.levels.map((level) => [level.id, level.built]), [['early', true]])
  assert.deepEqual(early.rungs.map((rung) => rung.id), ['dawn'])
  assert.deepEqual(early.marks, [])

  // A level with nothing to play yet is laid out all the same, and one with no place on the axis is not
  assert.deepEqual(laid(-4).levels.map((level) => [level.id, level.built]), [['middle', false]])
  assert.deepEqual(laid(0.5).levels.map((level) => level.id), ['late', 'soon'])
  assert.deepEqual(laid(0.5).rungs.map((rung) => rung.id), ['hand'])
  // A mark with no source is not drawn
  assert.deepEqual(laid(49).marks, [])

  // No view holds more than a screen's lines, a thousand screens on as at the start
  for (const at of [-13.3, -8.25, -0.2, 0.5, 1.3, 13, 99, 1000, 1e6]) {
    const layout = laid(at)
    assert.ok(layout.lines.length <= 11, `${layout.lines.length} lines at ${at}`)
    assert.ok(layout.lines.every((line) => line.at >= -1e-6 && line.at <= screen + 1e-6))
    assert.ok(layout.levels.every((level) => level.at >= 0 && level.at <= screen))
    assert.ok(layout.marks.every((mark) => mark.at >= 0 && mark.at <= screen))
  }
})

await test("every fault in a timeline's idea is said in words", () => {
  assert.deepEqual(timeline.validate(spec, idea, game), [])
  assert.deepEqual(timeline.validate({ perScreen: 0, lens: { from: -5e6, to: 100, screens: 0 }, beyond: 'powers' }, idea, game), [
    "The timeline of the idea 'long' holds 0 years a screen, which is not above 0.",
    "The timeline of the idea 'long' has a lens from -5000000 to 100 years, which are not both powers of ten.",
    "The timeline of the idea 'long' has a lens of 0 screens, which is not above 0.",
  ])
  assert.deepEqual(timeline.validate({ ...spec, lens: { from: 10, to: 100, screens: 1 } }, idea, game), ["The timeline of the idea 'long' has a lens from 10 to 100 years, which does not reach a year back and a year on."])
  const bare = defineJourney({ id: 'bare', name: 'Bare', rules: [], levels: [] })
  const ahead = defineJourney({ ...long, id: 'ahead', span: { from: 10, to: null, home: 0 }, rungs: [{ id: 'a', name: 'A', horizon: true }, { id: 'b', name: 'B', horizon: true }] })
  assert.deepEqual(timeline.validate(spec, { ...idea, journeys: ['bare', 'ahead'] }, { ...game, journeys: [bare, ahead] }), [
    "The timeline of the idea 'long' shows 2 journeys, and a timeline is one journey's.",
    "The timeline of the idea 'long' shows the journey 'bare', which stands on no axis.",
    "The timeline of the idea 'long' shows the journey 'bare', which has no span.",
    "The timeline of the idea 'long' shows the journey 'ahead', which begins at 10 years from today, which is not in the past.",
    "The timeline of the idea 'long' shows the journey 'ahead', which has more than one horizon.",
  ])
})
