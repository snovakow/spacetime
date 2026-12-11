import assert from 'node:assert/strict'
import test from 'node:test'
import { ending, endingWords } from './ending.ts'

// The culmination's shape: what each step holds, in order, and how long its counter runs

await test('its steps hold the counter with the thinning, then the dark, then the one unit with the words', () => {
  assert.deepEqual(
    ending.steps.map((step) => step.beats.map((beat) => beat.kind)),
    [['count', 'thin'], ['dark'], ['one', 'words']],
  )
  assert.equal(ending.steps[1].ticks, 180)
  assert.equal(ending.steps[2].ticks, 'hold')
  assert.equal(ending.skip, 'after-first')
  assert.equal(ending.look, 'second-genesis')
  assert.equal(ending.opensAfter, 'second-genesis')
})

await test('its counter runs by powers from a century to 10¹⁰⁰ years at fifteen ticks a power, 1,470 ticks, and ends on infinity', () => {
  const [step] = ending.steps
  const counter = step.beats[0]
  assert.equal(counter.kind, 'count')
  if (counter.kind !== 'count' || counter.from === undefined || counter.to === undefined) return
  assert.equal(step.ticks, undefined)
  assert.equal(step.ticksAPower, 15)
  assert.equal(counter.by, 'powers')
  assert.equal(counter.last, 'infinity')
  const powers = Math.log10(counter.to / counter.from)
  assert.equal(powers, 98)
  assert.equal(Math.round(step.ticksAPower * powers), 1470)
  // It names the three dates in the order it passes them, each inside its span
  const marks = counter.marks ?? []
  assert.deepEqual(marks.map((mark) => mark.name), ['the death of the Sun', 'the last star', 'the last black hole'])
  for (let place = 0; place < marks.length; place++) {
    assert.ok(marks[place].at > counter.from && marks[place].at <= counter.to)
    if (place > 0) assert.ok(marks[place].at > marks[place - 1].at)
  }
})

await test('its only words are the game’s own line, letter for letter', () => {
  const words = ending.steps[2].beats[1]
  assert.equal(words.kind, 'words')
  if (words.kind !== 'words') return
  assert.deepEqual(endingWords, { [words.key]: 'It exists because there is existence.' })
})
