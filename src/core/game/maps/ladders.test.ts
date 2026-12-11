import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel } from '../../rules/fixture.ts'
import { defineJourney } from '../journey.ts'
import type { Idea, Manifest } from '../manifest.ts'
import type { LaddersLayout, LaddersSpec } from './ladders.ts'
import { ladders, perPowerOf } from './ladders.ts'

// A pair of ladders made here: sizes from 10⁻¹⁸ to 10²⁶ of a unit and times from 10⁻²⁷ to 10¹⁸ of another, each
// measured from one of its unit, tied by a speed of 299,792,458 of the first to one of the second
const sizes = defineJourney({
  id: 'sizes',
  name: 'Sizes',
  rules: [],
  along: 'size',
  span: { from: 1e-18, to: 1e26, home: 1 },
  levels: [
    { ...fixtureLevel, id: 'small', name: 'Small', place: { size: 1e-10, clock: 1e-12 } },
    { id: 'large', name: 'Large', place: { size: 1e21, clock: 1e15 } },
  ],
  rungs: [{ id: 'low', name: 'Low', from: 1e-18, to: 1e-15 }],
})
const times = defineJourney({
  id: 'times',
  name: 'Times',
  rules: [],
  along: 'clock',
  span: { from: 1e-27, to: 1e18, home: 1 },
  levelSpan: 60,
  levels: [
    { ...fixtureLevel, id: 'quick', name: 'Quick', place: { size: 1e-3, clock: 1e-12 } },
    { id: 'slow', name: 'Slow', place: { size: 1e20, clock: 3.15576e15 } },
    { id: 'unplaced', name: 'Unplaced' },
  ],
  rungs: [{ id: 'beat', name: 'Beat', from: 0.1, to: 10 }],
  marks: [
    { id: 'heart', name: 'A heartbeat', at: 1, source: 'Taken as one second' },
    { id: 'life', name: 'A lifetime', at: 2.5e9, source: 'A table read', line: '79 years' },
    { id: 'guess', name: 'A guess', at: 1e-13 },
  ],
  stretches: [{ name: 'Its own', from: 0.05, to: 2.5e9, toSource: 'A table read' }],
  hands: true,
})
const spec: LaddersSpec = { ties: [{ name: 'Light', from: 'sizes', to: 'times', rate: 299792458 }] }
const idea: Idea = { id: 'both', name: 'Both', journeys: ['sizes', 'times'], map: { kind: 'ladders', ...spec } }
const game: Manifest = { id: 'made-here-3', title: 'Made here', ideas: [idea], journeys: [sizes, times] }

const screen = 844
const laid = (at: number, span = screen): LaddersLayout => ladders.layout(spec, [sizes, times], { at, span, tick: 0 })
const near = (value: number, wanted: number, within = 1e-6): void => assert.ok(Math.abs(value - wanted) <= within, `${value} is not within ${within} of ${wanted}`)

await test('two ladders stand side by side in powers of ten, level at home', () => {
  const layout = laid(0)
  const [left, right] = layout.ladders
  assert.deepEqual([left.journey, left.foot, left.top, left.home, left.side, left.hands], ['sizes', -18, 26, 0, -1, false])
  assert.deepEqual([right.journey, right.foot, right.top, right.home, right.side, right.hands], ['times', -27, 18, 0, 1, true])
  // A power of ten is a twelfth of the view tall, and the two stand 2.4 powers apart about the view's middle
  near(layout.perPower, screen / 12)
  near(left.perPower, screen / 12)
  near(right.span, screen)
  near(left.x, -1.2 * (screen / 12))
  near(right.x, 1.2 * (screen / 12))
  // And never nearer than 160 pixels, however short the view
  assert.deepEqual(laid(0, 390).ladders.map((ladder) => ladder.x), [-80, 80])
  // The view may stand anywhere from the lowest foot to the highest top
  assert.deepEqual([layout.least, layout.most], [-27, 26])
  // A view too short for twelve powers keeps a power tall enough for a hand
  assert.equal(perPowerOf(390), 40)
  near(perPowerOf(1200), 100)

  // A journey alone stands in the middle, its names to its right
  const alone = ladders.layout({}, [times], { at: 0, span: screen, tick: 0 })
  assert.deepEqual([alone.ladders.length, alone.ladders[0].x, alone.ladders[0].side], [1, 0, 1])
  assert.deepEqual(alone.ties, [])
  assert.deepEqual([alone.least, alone.most], [-27, 18])
})

await test("a ladder holds its journey's levels, rungs, marks and stretches, each at its power of ten", () => {
  const [left, right] = laid(0).ladders
  assert.deepEqual(left.levels, [
    { id: 'small', name: 'Small', at: -10, built: true },
    { id: 'large', name: 'Large', at: 21, built: false },
  ])
  assert.deepEqual(left.rungs, [{ id: 'low', name: 'Low', from: -18, to: -15 }])
  // A level on a ladder of clocks stands at the time it spans: sixty of its seconds
  assert.deepEqual(right.levels.map((level) => [level.id, level.built]), [['quick', true], ['slow', false]])
  near(right.levels[0].at, Math.log10(60e-12), 1e-9)
  near(right.levels[1].at, Math.log10(60 * 3.15576e15), 1e-9)
  assert.deepEqual(right.rungs, [{ id: 'beat', name: 'Beat', from: -1, to: 1 }])
  // A mark with no source is not drawn, and neither is an end of a stretch that has none
  assert.deepEqual(right.marks.map((mark) => mark.id), ['heart', 'life'])
  assert.equal(right.marks[0].at, 0)
  near(right.marks[1].at, 9.39794, 1e-5)
  assert.equal(right.marks[1].line, '79 years')
  assert.equal(right.stretches.length, 1)
  assert.equal(right.stretches[0].from, null)
  near(right.stretches[0].to ?? 0, 9.39794, 1e-5)
  // A ladder is the same wherever the view stands
  assert.deepEqual(laid(-20).ladders, laid(12.5).ladders)
})

await test('a tie at that speed drops 8.48 powers, and ties the two ladders end to end', () => {
  const perPower = screen / 12
  // At the foot: the line from 10⁻¹⁸ lands half a power above the foot of the other ladder, at 10⁻²⁷
  const foot = laid(-22)
  const first = foot.ties.find((tie) => tie.from === -18)
  assert.ok(first)
  near(first.drop, 8.477, 0.0005)
  near(first.to - foot.ladders[1].foot, 0.523, 0.0005)
  // At the top: the line from 10²⁶ lands half a power below the top of the other, at 10¹⁸
  const top = laid(22)
  const last = top.ties.find((tie) => tie.from === 26)
  assert.ok(last)
  near(last.drop, 8.477, 0.0005)
  near(top.ladders[1].top - last.to, 0.477, 0.0005)
  // And from one of its unit, at home
  const home = laid(0).ties.find((tie) => tie.from === 0)
  assert.ok(home)
  near(home.to, -8.477, 0.0005)

  // In pixels: each line runs between the two ladders and drops 8.48 powers of the view, from where its power
  // stands on the first
  for (const layout of [foot, top, laid(0), laid(3.3, 390)]) {
    assert.ok(layout.ties.length > 0)
    for (const tie of layout.ties) {
      assert.deepEqual([tie.name, tie.fromX, tie.toX], ['Light', layout.ladders[0].x, layout.ladders[1].x])
      near(tie.fromAt, (tie.from - layout.at) * layout.perPower + layout.span / 2, 1e-9)
      near(tie.fromAt - tie.toAt, 8.477 * layout.perPower, 0.0005 * layout.perPower)
      near(tie.drop, 8.477, 0.0005)
    }
  }
  near(home.fromAt, screen / 2)
  near(home.toAt, screen / 2 - 8.477 * perPower, 0.05)
})

await test('only the lines of a tie that cross the view are laid out', () => {
  // A view holds twelve powers, and a line drops eight and a half: those that leave inside it, and those that
  // leave above it and land inside or below
  assert.deepEqual(laid(0).ties.map((tie) => tie.from), [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])
  for (const at of [-27, -22, -9.3, 0, 7.7, 22, 26]) {
    const layout = laid(at)
    assert.ok(layout.ties.length <= 22, `${layout.ties.length} lines at ${at}`)
    for (const tie of layout.ties) {
      assert.ok(tie.fromAt >= 0 && tie.toAt <= screen, `the line from ${tie.from} does not cross the view at ${at}`)
      assert.ok(tie.from >= -18 && tie.from <= 26 && tie.to >= -27 && tie.to <= 18)
    }
  }
  // None leaves from below the first ladder's foot or lands above the second's top
  assert.equal(laid(-27).ties[0].from, -18)
  assert.equal(laid(26).ties.at(-1)?.from, 26)
  // A tie that names a journey the map does not hold, or has no rate, lays nothing out
  assert.deepEqual(ladders.layout({ ties: [{ name: 'Stray', from: 'sizes', to: 'elsewhere', rate: 3 }] }, [sizes, times], { at: 0, span: screen, tick: 0 }).ties, [])
  assert.deepEqual(ladders.layout({ ties: [{ name: 'Still', from: 'sizes', to: 'times', rate: 0 }] }, [sizes, times], { at: 0, span: screen, tick: 0 }).ties, [])
})

await test("every fault in a pair of ladders' idea is said in words", () => {
  assert.deepEqual(ladders.validate(spec, idea, game), [])
  assert.deepEqual(ladders.validate({}, { ...idea, journeys: ['times'] }, game), [])
  const bare = defineJourney({ id: 'bare', name: 'Bare', rules: [], levels: [] })
  const endless = defineJourney({ ...times, id: 'endless', span: { from: 1e-3, to: null, home: 1 }, rungs: [{ id: 'far', name: 'Far', horizon: true }] })
  const adrift = defineJourney({ ...times, id: 'adrift', span: { from: 10, to: 1000, home: 1 } })
  assert.deepEqual(ladders.validate({ ties: [{ name: 'Loose', from: 'bare', to: 'nowhere', rate: 0 }, { name: 'Loop', from: 'bare', to: 'bare', rate: 1 }] }, { ...idea, journeys: ['bare', 'endless'] }, { ...game, journeys: [bare, endless, adrift] }), [
    "The ladders of the idea 'both' show the journey 'bare', which stands on no axis.",
    "The ladders of the idea 'both' show the journey 'bare', which has no span.",
    "The ladders of the idea 'both' show the journey 'endless', which has no top.",
    "The ladders of the idea 'both' show the journey 'endless', which has a horizon, and a ladder has a top.",
    "The ladders of the idea 'both' have the tie 'Loose', which names the journey 'nowhere', which the idea does not show.",
    "The ladders of the idea 'both' have the tie 'Loose', which has a rate of 0, which is not above 0.",
    "The ladders of the idea 'both' have the tie 'Loop', which ties a ladder to itself.",
  ])
  assert.deepEqual(ladders.validate({}, { ...idea, journeys: ['adrift'] }, { ...game, journeys: [adrift] }), ["The ladders of the idea 'both' show the journey 'adrift', which spans 10 to 1000 from 1, which is no ladder with its home on it."])
})
