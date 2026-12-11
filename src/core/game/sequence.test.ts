import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../rules/clock.ts'
import { fixtureLevel } from '../rules/fixture.ts'
import { fixtureGame } from './fixture.ts'
import { defineJourney } from './journey.ts'
import type { Step } from './sequence.ts'
import { lengthOf, passageBetween, play } from './sequence.ts'

await test('a step is its own ticks, or thirty ticks a power unless it says, rounded to a whole tick', () => {
  assert.equal(lengthOf({ ticks: 240, beats: [{ kind: 'count', by: 'years' }] }), 240)
  assert.equal(lengthOf({ ticks: 'hold', beats: [{ kind: 'one' }] }), 'hold')
  assert.equal(lengthOf({ beats: [{ kind: 'regear', from: 1, to: 1000 }] }), 90)
  assert.equal(lengthOf({ ticksAPower: 15, beats: [{ kind: 'count', from: 100, to: 1e100, by: 'powers' }, { kind: 'thin' }] }), 1470)
  // 0.4771 powers at thirty a power is 14.3 ticks
  assert.equal(lengthOf({ beats: [{ kind: 'pullback', from: 1, to: 3 }] }), 14)
  // The most any beat of the step spans
  assert.equal(lengthOf({ beats: [{ kind: 'pullback', from: 1, to: 100 }, { kind: 'regear', from: 1, to: 1e5 }] }), 150)
  // A step of beats that span no power and that says no ticks has none
  assert.equal(lengthOf({ beats: [{ kind: 'fuse' }] }), 0)
})

await test("the passage between two levels has each beat's ends filled from the two levels' places", () => {
  const journey = defineJourney({
    id: 'walk',
    name: 'Walk',
    rules: [],
    levels: [],
    passage: {
      along: 'size',
      steps: [{ ticks: 30, beats: [{ kind: 'fuse' }] }, { beats: [{ kind: 'pullback' }, { kind: 'regear', from: 2 }] }, { ticks: 60, beats: [{ kind: 'count', by: 'years', to: 7 }] }],
    },
  })
  const from = { ...fixtureLevel, place: { size: 1e-3, clock: 1 } }
  const to = { ...fixtureLevel, id: 'far', place: { size: 10, clock: 5 } }
  const steps = passageBetween(journey, from, to)
  assert.deepEqual(steps, [
    { ticks: 30, beats: [{ kind: 'fuse' }] },
    { beats: [{ kind: 'pullback', from: 1e-3, to: 10 }, { kind: 'regear', from: 2, to: 10 }] },
    { ticks: 60, beats: [{ kind: 'count', by: 'years', from: 1e-3, to: 7 }] },
  ])
  // The journey's own data is not changed
  assert.deepEqual(journey.passage?.steps[1], { beats: [{ kind: 'pullback' }, { kind: 'regear', from: 2 }] })
  // A level with no place on the axis leaves the beats as they are, and a journey with no passage has none
  assert.equal(passageBetween(journey, fixtureLevel, to), journey.passage?.steps)
  assert.equal(passageBetween({ ...journey, passage: undefined }, from, to), null)
  // The core's small game: its passage changes gear from the first level's clock to the second's
  const [near, far] = fixtureGame.journeys[0].levels
  const small = passageBetween(fixtureGame.journeys[0], near, far)
  assert.deepEqual(small, [{ beats: [{ kind: 'regear', from: 1, to: 1000 }] }])
  assert.equal(small && lengthOf(small[0]), 90)
})

const steps: readonly Step[] = [
  { ticks: 4, beats: [{ kind: 'fuse' }] },
  { beats: [{ kind: 'pullback', from: 1, to: 10 }] },
  { ticks: 2, beats: [{ kind: 'dark' }] },
]

await test('one tick gives one tableau, and each step plays to its own end', () => {
  const sequence = play(steps, { mass: 25 })
  assert.deepEqual([sequence.tick, sequence.step, sequence.u, sequence.done], [0, 0, 0, false])
  assert.deepEqual(sequence.tableau, { show: 'mass', count: 25, zoom: 0, spread: 1, dim: 0 })
  const seen: string[] = []
  const tableau = sequence.tableau
  while (!sequence.done) {
    assert.equal(sequence.advance(tickLength), 1)
    // One object, written anew
    assert.equal(sequence.tableau, tableau)
    seen.push(`${sequence.tick}:${sequence.step}:${sequence.u.toFixed(3)}:${tableau.show}:${tableau.zoom.toFixed(3)}`)
  }
  assert.deepEqual(seen, [
    '1:0:0.250:mass:0.000',
    '2:0:0.500:mass:0.000',
    '3:0:0.750:mass:0.000',
    '4:0:1.000:one:0.000',
    ...Array.from({ length: 30 }, (_, place) => `${5 + place}:1:${((place + 1) / 30).toFixed(3)}:one:${((place + 1) / 30).toFixed(3)}`),
    '35:2:0.500:none:0.000',
    '36:2:1.000:none:0.000',
  ])
  // Done, it takes no more time
  assert.equal(sequence.advance(1), 0)
  assert.equal(sequence.tick, 36)
})

await test('it takes whole ticks, a few at the most, and keeps what is left of one', () => {
  const sequence = play(steps, { mass: 25 })
  assert.equal(sequence.advance(tickLength * 2.5), 2)
  assert.ok(Math.abs(sequence.alpha - 0.5) < 1e-9)
  assert.equal(sequence.advance(tickLength * 0.5), 1)
  assert.equal(sequence.advance(1), 5)
  assert.equal(sequence.tick, 8)
})

await test('a skip ends it at once, and a held step is never done of itself', () => {
  const skipped = play(steps, { mass: 25 })
  skipped.advance(tickLength)
  skipped.skip()
  assert.equal(skipped.done, true)
  assert.equal(skipped.advance(1), 0)

  const held = play([{ ticks: 3, beats: [{ kind: 'dark' }] }, { ticks: 'hold', beats: [{ kind: 'one' }, { kind: 'words', key: 'line' }] }], { mass: 9 })
  for (let frame = 0; frame < 600; frame++) held.advance(tickLength)
  assert.deepEqual([held.done, held.step, held.u, held.tick], [false, 1, 1, 600])
  assert.deepEqual(held.tableau, { show: 'one', count: 1, zoom: 0, spread: 1, dim: 0 })
  assert.equal(held.viewOf(1), 'line')
  assert.equal(held.viewOf(0), null)
  assert.equal(held.viewOf(2), null)
  held.skip()
  assert.equal(held.done, true)
})

await test("a view is its beat's at the tick in hand, and asking for it leaves the tableau as it was", () => {
  const sequence = play([{ ticksAPower: 10, beats: [{ kind: 'regear', from: 1, to: 1e4 }, { kind: 'thin' }] }], { mass: 3 })
  sequence.advance(tickLength * 5)
  sequence.advance(tickLength * 5)
  const before = { ...sequence.tableau }
  assert.equal(sequence.viewOf(0), 0.25 * 4)
  assert.equal(sequence.viewOf(1), null)
  assert.deepEqual(sequence.tableau, before)
  // An empty sequence is done before it begins
  assert.equal(play([], { mass: 1 }).done, true)
})
