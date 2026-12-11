import type { BeatKind } from './beat.ts'

// The fuse: the whole mass draws in on its centre until it is one unit, which is what the next level begins
// with. It eases in and out, so the mass gathers slowly, closes fast and settles. It has no view of its own on the
// page: the stage alone draws it
export const fuse: BeatKind<{}, null> = {
  built: true,
  tuning: {},
  write(_spec, u, mass, tableau) {
    const eased = u * u * (3 - 2 * u)
    if (u < 1) {
      tableau.show = 'mass'
      tableau.count = mass
      tableau.spread = 1 - eased
    } else {
      tableau.show = 'one'
      tableau.count = 1
      tableau.spread = 1
    }
    return null
  },
}
