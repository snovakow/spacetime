import assert from 'node:assert/strict'
import test from 'node:test'
import { angleAfter, crossing, emptyProgress, isBuilt, placeOn, playThrough, saySpan, spanAtClock, startOf, validateGame } from '../../core/index.ts'
import { game, speedOfLight, year } from './game.ts'

// The game as the page plays it. Nothing here names a level: each built level the manifest holds is played, so
// the test stands as levels are added

const seeds = [1, 2, 3, 4, 5]

await test("the game's folder is its id, and the manifest validates", () => {
  assert.equal(game.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(game.title, 'Spacetime')
  assert.deepEqual(validateGame(game), [])
})

await test('each journey validates alone, in a game made of it', () => {
  for (const journey of game.journeys) assert.deepEqual(validateGame({ id: game.id, title: game.title, journeys: [journey] }), [], journey.id)
})

await test('each built level, started as the page starts it, is finished by the pilot: its count for five seeds', (t) => {
  const built = game.journeys.flatMap((journey) => journey.levels.filter(isBuilt))
  assert.ok(built.length > 0, 'the game has a level to play')
  for (const level of built) {
    const start = startOf(game, level, emptyProgress)
    for (const seed of seeds) {
      const result = playThrough(level, { ...start, seed, pilot: true })
      t.diagnostic(`${level.id}, seed ${seed}: count ${result.count}, ${result.stars} stars, ${result.ticks} ticks, ${result.finished ? 'finished' : 'lost'}`)
      assert.ok(result.finished && result.stars >= 1, `${level.id}, seed ${seed}`)
    }
  }
})

await test("light's arithmetic, on the game's own numbers: a metre, a picosecond, a week, a millisecond", () => {
  const time = game.journeys.find((journey) => journey.id === 'time')
  const markAt = (id: string): number => time?.marks?.find((mark) => mark.id === id)?.at ?? Number.NaN
  const heartbeat = markAt('heartbeat')
  const lifetime = markAt('lifetime')
  const galaxy = markAt('galaxy')

  // Light crosses a metre in 3.3 billionths of a second
  assert.equal(Number(crossing(1, speedOfLight).toPrecision(2)), 3.3e-9)
  // At a picosecond to the second a heartbeat takes about 32,000 years of play
  assert.equal(Math.round(spanAtClock(heartbeat, 1e-12) / year / 1000), 32)
  assert.equal(saySpan(spanAtClock(heartbeat, 1e-12)), '32,000 years')
  // At a week to the second a lifetime takes about 69 minutes, and the galaxy turns once in about 370 years
  assert.equal(Math.round(spanAtClock(lifetime, 604_800) / 60), 69)
  assert.equal(saySpan(spanAtClock(lifetime, 604_800)), '69 minutes')
  assert.equal(Math.round(spanAtClock(galaxy, 604_800) / year / 10), 37)
  assert.equal(saySpan(spanAtClock(galaxy, 604_800)), '370 years')
  // At a millisecond to the second a heartbeat's hand has turned 0.06 of a circle after sixty seconds
  assert.ok(Math.abs(angleAfter(heartbeat, 1e-3, 60) - 0.06) < 1e-12)

  // Light ties the ladders eight and a half powers apart: each line drops 8.48 powers, the first landing half a
  // power above Time's foot and the last half a power below its top
  const space = game.journeys.find((journey) => journey.id === 'space')
  const drop = placeOn(speedOfLight, 1)
  assert.equal(Math.round(drop * 100) / 100, 8.48)
  assert.ok(space?.span && time?.span && space.span.to !== null && time.span.to !== null)
  const lands = (size: number): number => placeOn(crossing(size, speedOfLight), 1)
  assert.equal(Math.round((lands(space.span.from) - placeOn(time.span.from, 1)) * 10) / 10, 0.5)
  assert.equal(Math.round((placeOn(time.span.to, 1) - lands(space.span.to)) * 10) / 10, 0.5)
})

await test('its axes in words: a size, a date that moves on by the clock, and a clock', () => {
  const axes = game.axes ?? {}
  assert.deepEqual(Object.keys(axes), ['size', 'date', 'clock'])
  assert.equal(axes.size.format(100), '100 m')
  assert.equal(axes.date.format(-13.6e9), '13.6 billion years ago')
  assert.equal(axes.date.format(0), 'today')
  assert.equal(axes.date.format(100), '100 years on')
  assert.equal(axes.clock.format(1e-12), '1 s is 1 picosecond')
  assert.equal(axes.clock.format(1e-3), '1 s is 1 millisecond')
  assert.equal(axes.clock.format(1), '1 s is 1 second')
  assert.equal(axes.clock.format(604_800), '1 s is 7 days')
  assert.equal(axes.clock.format(3.15576e15), '1 s is 100 million years')
  // A span just short of a unit is that unit, to two figures
  assert.equal(axes.clock.format(0.997), '1 s is 1 second')
  assert.equal(axes.clock.format(0.997e-3), '1 s is 1 millisecond')
  assert.equal(axes.clock.format(0.994e-3), '1 s is 990 microseconds')
  // The date moves on by the clock: at a second to the second, a minute's play is a minute, said as a span
  const moved = (place: Readonly<Record<string, number>>, seconds: number): number => axes.date.moved?.(place, seconds) ?? Number.NaN
  const place = { size: 100, date: -1000, clock: 1 }
  assert.equal(moved(place, 0), 0)
  assert.equal(axes.date.format(moved(place, 1)), '1 second on')
  assert.equal(axes.date.format(moved(place, 42)), '42 seconds on')
  assert.equal(axes.date.format(moved({ date: -13.6e9, clock: 1e12 }, 60)), '1.9 million years on')
  assert.equal(axes.date.format(moved({ date: 0, clock: 1e-12 }, 60)), '60 picoseconds on')
  // However far back a level stands, what its date has moved is said whole
  assert.equal(axes.date.format(moved({ date: -66, clock: 1e-12 }, 1)), '1 picosecond on')
  assert.equal(axes.date.format(moved({ date: -5e8, clock: 1 }, 3)), '3 seconds on')
})
