import { defineGame, sayLength, sayPower, saySpan, sayYears } from '../../core/index.ts'
import type { Place } from '../../core/index.ts'
import { endingWords } from './evolution/ending.ts'
import { journey as evolution } from './evolution/journey.ts'
import { journey as space } from './space/journey.ts'
import { journey as time } from './time/journey.ts'

// Spacetime: a crowd runner under one law, that a level starts with one and ends with many. Its journeys in the
// order its two ideas name them: Evolution, then Space and Time, the two of Scale.
//
// Every level stands on three axes: a size in metres, a date in years from today with the past below zero, and a
// clock, how many seconds pass in one second of play. The date moves on as a level plays, by its clock

// The speed of light in a vacuum, exact by the metre's own definition: 299,792,458 m/s (Wikipedia, Speed of
// light). It ties Space's ladder of sizes to Time's ladder of clocks, each size to the time light takes to cross
// it, eight and a half powers of ten down
export const speedOfLight = 299_792_458

// A year of 365.25 days, in seconds, as the scale's own words count one
export const year = 31_557_600

// Spans of time under a second, each a thousandth of the one before
const under = [
  [1e-3, 'millisecond'],
  [1e-6, 'microsecond'],
  [1e-9, 'nanosecond'],
  [1e-12, 'picosecond'],
  [1e-15, 'femtosecond'],
  [1e-18, 'attosecond'],
] as const

// A span of time in words, to two figures: from a second up as the scale says a span, under it by the thousandths
// of a second, and past the last of those by its power of ten. A unit is taken once the span makes at least one of
// it to two figures, so that 0.997 of a second is 1 second, and not 1000 milliseconds
export function sayTime(seconds: number): string {
  if (Number(seconds.toPrecision(2)) >= 1) return saySpan(seconds)
  for (const [each, name] of under) {
    const figures = Number((seconds / each).toPrecision(2))
    if (figures < 1) continue
    return `${figures} ${figures === 1 ? name : `${name}s`}`
  }
  return `${sayPower(Math.log10(seconds))} seconds`
}

// A date in years from today: so many years ago, today, or so many years on. One within a year of today is said
// as a span of time, as a date moves on through a level played near a second to the second
export function sayDate(years: number): string {
  if (years === 0) return 'today'
  const size = Math.abs(years)
  const said = size >= 1 ? sayYears(size) : sayTime(size * year)
  return years < 0 ? `${said} ago` : `${said} on`
}

// A clock: what one second of play stands for
export function sayClock(seconds: number): string {
  return `1 s is ${sayTime(seconds)}`
}

// How far a level's date has moved after some seconds of its play: on by its clock, in years
function dateMoved(place: Place, secondsPlayed: number): number {
  const clock = Object.hasOwn(place, 'clock') ? place.clock : 1
  return (secondsPlayed * clock) / year
}

export const game = defineGame({
  id: 'spacetime',
  title: 'Spacetime',
  line: 'Every level starts with one and ends with many.',
  axes: {
    size: { name: 'Size', format: sayLength },
    date: { name: 'Date', format: sayDate, moved: dateMoved },
    clock: { name: 'Clock', format: sayClock },
  },
  ideas: [
    {
      id: 'evolution',
      name: 'Evolution',
      line: 'How long',
      journeys: ['evolution'],
      // A screen for each billion years up to today. The lens holds the last ten million years and the first
      // century to come in one screen, a power of ten of years each; past it a screen is a power of ten of years
      map: { kind: 'timeline', perScreen: 1e9, lens: { from: -1e7, to: 100, screens: 1 }, beyond: 'powers' },
    },
    {
      id: 'scale',
      name: 'Scale',
      line: 'How big, and how fast, tied by light',
      journeys: ['space', 'time'],
      map: { kind: 'ladders', ties: [{ name: 'light', from: 'space', to: 'time', rate: speedOfLight }] },
    },
  ],
  journeys: [evolution, space, time],
  // Small is high and vast is low: a twelfth of an octave for each power of ten of size. And a fast clock is
  // quick: a twenty-fourth of an octave of tempo for each power of ten the clock stands under a second
  sound: { pitch: { axis: 'size', perPower: -1 / 12 }, tempo: { axis: 'clock', perPower: -1 / 24 } },
  words: { ...endingWords },
})
