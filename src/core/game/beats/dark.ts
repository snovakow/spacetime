import type { BeatKind } from './beat.ts'

// The dark: nothing is shown. It is what the game does not draw, and has no view on the page
export const dark: BeatKind<{}, null> = {
  built: true,
  tuning: {},
  write(_spec, _u, _mass, tableau) {
    tableau.show = 'none'
    tableau.dim = 1
    return null
  },
}
