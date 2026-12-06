import { cueKinds } from '../rules/cues.ts'
import type { CueKind } from '../rules/cues.ts'

// What keeps the synth from a din: a cap on the sounds at once, and a throttle on each kind of cue, so that a
// volley of shots or a horde's losses in one tick is heard as one sound and not as a hundred. It is plain
// arithmetic on the context's clock, so it is tested without one

export interface LimitNumbers {
  // The most sounds at once
  readonly voices: number
  // The seconds after a sound of a kind of cue before another of that kind may start
  readonly gap: number
}

export const limitNumbers: LimitNumbers = Object.freeze({ voices: 12, gap: 0.05 })

// What a time may fall short of the gap's end by and still be at it, since the clock's seconds are sums of
// fractions that binary cannot hold exactly
const near = 1e-9

export interface Limit {
  // Whether a sound of a kind of cue may start at a time on the context's clock: not while the cap's number of
  // sounds still sound, and not within the gap after the last sound of that kind
  admits(cue: CueKind, now: number): boolean
  // A sound of a kind of cue has started at a time, and lasts so many seconds
  started(cue: CueKind, now: number, lasts: number): void
  // How many sounds still sound at a time
  sounding(now: number): number
}

// A limit holds a number for each voice the cap allows, the time its sound ends, and one for each kind of cue,
// the time its last sound started, so that it makes nothing as it is asked
export function createLimit(numbers: LimitNumbers = limitNumbers): Limit {
  const ends = new Float64Array(numbers.voices).fill(Number.NEGATIVE_INFINITY)
  const last = new Float64Array(cueKinds.length).fill(Number.NEGATIVE_INFINITY)
  // The voice whose sound ends first, which is free where it has ended
  const freest = (): number => {
    let found = 0
    for (let voice = 1; voice < ends.length; voice++) if (ends[voice] < ends[found]) found = voice
    return found
  }
  return {
    admits(cue, now) {
      if (now - last[cueKinds.indexOf(cue)] < numbers.gap - near) return false
      return ends.length > 0 && ends[freest()] <= now
    },
    started(cue, now, lasts) {
      last[cueKinds.indexOf(cue)] = now
      ends[freest()] = now + lasts
    },
    sounding(now) {
      let count = 0
      for (let voice = 0; voice < ends.length; voice++) if (ends[voice] > now) count += 1
      return count
    },
  }
}
