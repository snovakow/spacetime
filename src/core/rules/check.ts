import { tickLength } from './clock.ts'
import type { DeepPartial } from './kind.ts'
import type { BuiltLevel, Level, Specs } from './level.ts'
import { isBuilt, validateLevel } from './level.ts'
import type { JourneyRuleId, Kinds } from './registry.ts'
import type { Carried, Result, RunOptions } from './run.ts'
import { createRun } from './run.ts'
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

const fiveSeeds = [1, 2, 3, 4, 5]

// The seconds a level may last, and the seconds from its start within which it must first offer a choice
const shortest = 45
const longest = 75
const choice = 3

// A run played to its result a tick at a time, with the count it held after each tick of the first seconds
function play(level: BuiltLevel<Specs>, options: RunOptions): { result: Result; early: readonly number[] } {
  const run = createRun(level, options)
  const intent = { steer: 0, pace: 0 }
  const early: number[] = []
  let result = run.result
  while (!result) {
    run.advance(tickLength, intent)
    if (run.tick * tickLength <= choice) early.push(run.count)
    result = run.result
  }
  return { result, early }
}

const seconds = (ticks: number): string => (ticks * tickLength).toFixed(1)
const stars = (count: number): string => (count === 1 ? '1 star' : `${count} stars`)

// The checks every level's test shares, each failure in words: the level validates; the pilot takes a star on
// each seed, in the time a level may last; a run with no steering ends under three stars and under the pilot's
// count; the pilot's run and a run whose pilot seeks the worst differ in count within three seconds of the
// start; and a pilot seeking the worst is lost, or takes one star at most
export const checkLevel: (level: Level<Specs>, options?: CheckOptions) => readonly string[] = (level, options = {}) => {
  const faults = validateLevel(level, options.kinds)
  if (faults.length > 0) return faults
  if (!isBuilt(level)) return ['The level has nothing to play.']

  const failures: string[] = []
  for (const seed of options.seeds ?? fiveSeeds) {
    const shared = { seed, rules: options.rules, carried: options.carried, tuning: options.tuning, kinds: options.kinds }
    const piloted = play(level, { ...shared, pilot: true })
    const unsteered = play(level, { ...shared, pilot: false })
    const worst = play(level, { ...shared, pilot: 'worst' })
    const say = (words: string): void => void failures.push(`Seed ${seed}: ${words}`)

    const best = piloted.result
    if (!best.finished) say(`the pilot's run was lost ${Math.round(best.progress * 100)}% of the way along its course, after ${seconds(best.ticks)} seconds.`)
    else if (best.ticks * tickLength < shortest || best.ticks * tickLength > longest) say(`the pilot's run took ${seconds(best.ticks)} seconds, outside the ${shortest} to ${longest} a level may last.`)

    if (unsteered.result.stars === 3) say('a run with no steering took three stars.')
    if (unsteered.result.count >= best.count) say(`a run with no steering ended on ${unsteered.result.count}, no lower than the pilot's ${best.count}.`)

    if (!piloted.early.some((count, tick) => count !== worst.early[tick])) say(`the pilot's run and the worst-seeking run hold the same count for the first ${choice} seconds, so nothing is chosen in them.`)
    if (worst.result.finished && worst.result.stars > 1) say(`the worst-seeking run finished with ${stars(worst.result.stars)}, on ${worst.result.count}.`)
  }
  return failures
}
