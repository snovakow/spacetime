import type { Built } from '../../rules/kind.ts'
import type { Tableau } from '../tableau.ts'

// A beat is one of the things a step of a passage or an ending plays: the mass drawn into one, a pull back through
// the powers, a counter of years, a change of gear, and the rest. It is pure arithmetic over how far through its
// step the sequence stands, so the stage and the page draw one moment from one number. S is the data a step gives
// it beside its id, and V what its own 2D view in the shell draws, a type each beat's file exports
export interface BeatKind<S = {}, V = unknown> extends Built<S> {
  // How many powers of ten it spans, for a step that gives no ticks of its own and is timed a power at a time
  powers?(spec: S): number
  // At u, 0 to 1 through its step: it writes its own fields of the tableau, and gives what its view draws. mass is
  // the count the sequence was started with
  write(spec: S, u: number, mass: number, tableau: Tableau): V
}
