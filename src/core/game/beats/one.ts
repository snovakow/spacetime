import type { BeatKind } from './beat.ts'

// One unit is there, as at the start of every level, without a cause. The stage alone draws it
export const one: BeatKind<{}, null> = {
  built: true,
  tuning: {},
  write(_spec, _u, _mass, tableau) {
    tableau.show = 'one'
    tableau.count = 1
    return null
  },
}
