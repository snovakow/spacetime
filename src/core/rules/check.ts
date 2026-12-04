// Not built yet.
import type { DeepPartial } from './kind.ts'
import type { Level, Specs } from './level.ts'
import type { JourneyRuleId, Kinds } from './registry.ts'
import type { Carried } from './run.ts'
import type { Tuning } from './tuning.ts'

export interface CheckOptions {
  // Five of the check's own unless given
  seeds?: readonly number[]
  rules?: readonly JourneyRuleId[]
  carried?: Carried
  tuning?: DeepPartial<Tuning>
  // The registry's tables, unless a test hands its own
  kinds?: Kinds
}

// The checks every level's test shares, each failure in words: the level validates; the pilot takes a star on
// each seed, in the time a level may last; a run with no steering ends under three stars and under the pilot's
// count; the pilot's run and a run whose pilot seeks the worst differ in count within three seconds of the
// start; and a pilot seeking the worst is lost, or takes one star at most
export const checkLevel: (level: Level<Specs>, options?: CheckOptions) => readonly string[] = () => {
  throw new Error('The shared checks are not built yet')
}
