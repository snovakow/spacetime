import type { Ending } from '../../../core/index.ts'

// Evolution's ending, the culmination: God. The counter of years runs on from a century ahead and does not stop.
// It names three dates as it passes them, the death of the Sun, the last star and the last black hole, while the
// mass that was carried thins until it is as even and as cold as everything else: the heat death. The counter runs
// out of digits and reads ∞. The dark is held: the unknown that is to exist. Then one unit is there, as at the
// start of every level, with the only words the game ends on, until a press.
//
// The counter runs evenly through the powers of ten, as the map's future does, fifteen ticks a power: 98 powers
// from a century to 10¹⁰⁰ years, which is 24.5 seconds, so the death of the Sun and the last star pass in its
// first three seconds and the last black hole more than twenty after them. A slower first stretch would be a step
// of its own before this one.
//
// The dates are orders of magnitude, from Wikipedia's pages on the Sun and on the future of an expanding universe:
// the Sun runs out of hydrogen in its core in about five billion years, the era of stars ends about 10¹⁴ years
// after the Big Bang, and black holes evaporate at around 10¹⁰⁰ years

// The line the ending's words name by its key, which the game's words hold
export const endingWords = { god: 'It exists because there is existence.' } as const

export const ending: Ending = {
  name: 'God',
  // It is drawn in the look of the level it follows
  look: 'second-genesis',
  opensAfter: 'second-genesis',
  skip: 'after-first',
  steps: [
    {
      ticksAPower: 15,
      beats: [
        {
          kind: 'count',
          from: 100,
          to: 1e100,
          by: 'powers',
          marks: [
            { at: 5e9, name: 'the death of the Sun' },
            { at: 1e14, name: 'the last star' },
            { at: 1e100, name: 'the last black hole' },
          ],
          last: 'infinity',
        },
        { kind: 'thin' },
      ],
    },
    { ticks: 180, beats: [{ kind: 'dark' }] },
    { ticks: 'hold', beats: [{ kind: 'one' }, { kind: 'words', key: 'god' }] },
  ],
}
