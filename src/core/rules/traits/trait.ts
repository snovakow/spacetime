import type { Built } from '../kind.ts'
import type { Tuning } from '../tuning.ts'

// What a trait is: a name, a line, and one change to the numbers of the run that carries it
export interface Trait<N extends object = {}> extends Built<{}, N> {
  readonly name: string
  readonly line: string
  // Changes the run's own copy of the tuning, never the gathered defaults
  apply(tuning: Tuning, numbers: N): void
}
