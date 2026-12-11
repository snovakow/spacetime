import type { BeatKind } from './beat.ts'

// How far apart the mass stands once it is even, as a factor on its spacing, and how dim the picture is then: near
// the dark that follows it
const spreadTo = 7
const dimTo = 0.9

// The thinning: the mass spreads and dims until nothing in it differs from anything else, in warmth or in number.
// It is the game's one law run to its end. It eases in, so it begins unseen, and has no view on the page
export const thin: BeatKind<{}, null> = {
  built: true,
  tuning: {},
  write(_spec, u, _mass, tableau) {
    const eased = u * u * (3 - 2 * u)
    tableau.spread = 1 + eased * (spreadTo - 1)
    tableau.dim = eased * dimTo
    return null
  },
}
