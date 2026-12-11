import type { SpecOf } from '../rules/kind.ts'
import type { Level } from '../rules/level.ts'
import { createClock } from '../rules/clock.ts'
import type { BeatKind } from './beats/beat.ts'
import type { Journey } from './journey.ts'
import { beats } from './registry.ts'
import type { Tableau } from './tableau.ts'

// One beat of a step, by its id, with that beat's own data beside it
export type Beat = SpecOf<typeof beats>

// One step of a sequence: the beats that play through it, together, for its length. One type for a passage and an
// ending. A step that spans powers of ten may be timed a power at a time, by ticksAPower times the powers its
// beats span; one held waits for a press
export interface Step {
  readonly ticks?: number | 'hold'
  readonly ticksAPower?: number
  readonly beats: readonly Beat[]
}

// A sequence is what plays between levels or at an ending: steps in order, each a length in ticks and the beats
// that play through it. It is pure and keeps the only time there is while it plays, so the stage and the page
// both draw from its one timeline. The first six members are all the stage, the store and the one frame read of a
// sequence in play; the rest are for the beats' own views on the page
export interface SequencePlay {
  // Fixed steps taken: the game's clock while a sequence plays
  readonly tick: number
  // 0 to 1 past the last step, for the drawing to mix the last two by
  readonly alpha: number
  // What the stage draws at this tick. One object, written anew at every step
  readonly tableau: Tableau
  // Set once its last step has played, or it was skipped. A sequence that ends on a held step is never done of
  // itself: a press ends it
  readonly done: boolean
  // Takes the seconds as whole steps, a few at most, and gives how many it took. The only way a sequence moves
  advance(seconds: number): number
  // Ends it at once, where it may be skipped
  skip(): void
  // Its steps, as it plays them, with the ends of each beat filled in
  readonly steps: readonly Step[]
  // Which step is playing, and how far through it, 0 to 1. A held step stands at 1 from its first tick
  readonly step: number
  readonly u: number
  // What the view of the step's beat at this place draws now, of the type its beat's file exports
  viewOf(beat: number): unknown
}

// How many ticks a step spans a power of ten where it says nothing of its own
const ticksAPower = 30

// The most ticks a sequence takes in one frame, as a run takes
const mostSteps = 5

// A beat's kind, where it is built
function kindOf(beat: Beat): BeatKind<unknown> | null {
  const kind = beats[beat.kind]
  return kind.built ? kind : null
}

// A step's length: its own ticks, or held for a press; or, where it gives neither, its ticks a power times the most
// powers of ten any of its beats spans, rounded to a whole tick
export function lengthOf(step: Step): number | 'hold' {
  if (step.ticks !== undefined) return step.ticks
  let powers = 0
  for (const beat of step.beats) powers = Math.max(powers, kindOf(beat)?.powers?.(beat) ?? 0)
  return Math.round((step.ticksAPower ?? ticksAPower) * powers)
}

// A beat with its ends filled where it leaves them out, for the kinds that run between two places
function filled(beat: Beat, from: number, to: number): Beat {
  switch (beat.kind) {
    case 'pullback':
    case 'count':
    case 'regear':
      return { ...beat, from: beat.from ?? from, to: beat.to ?? to }
    default:
      return beat
  }
}

// A journey's passage from one of its levels into another, with each beat's ends filled from the two levels'
// places along the passage's axis. null where the journey has none. Where a level has no place on that axis, the
// beats are left as the journey gives them
export function passageBetween(journey: Journey, from: Level, to: Level): readonly Step[] | null {
  const passage = journey.passage
  if (!passage) return null
  const start = from.place?.[passage.along]
  const end = to.place?.[passage.along]
  if (start === undefined || end === undefined) return passage.steps
  return passage.steps.map((step) => ({ ...step, beats: step.beats.map((beat) => filled(beat, start, end)) }))
}

// Where each number the player keeps stands in its array. They are kept in one, and not in variables of this
// function, since a number with a fraction written to such a variable is made anew on the heap at every write
const at = { tick: 0, step: 1, u: 2 } as const

// Plays a sequence's steps. mass is the count it starts with: a run's count, or a level's best count, or its
// critical mass where it has none
export function play(steps: readonly Step[], carried: { mass: number }): SequencePlay {
  const mass = carried.mass
  // Each step's length, and the tick it ends on, counted from the sequence's start. A held step never ends
  const lengths = new Float64Array(steps.length)
  const ends = new Float64Array(steps.length)
  let total = 0
  steps.forEach((step, place) => {
    const length = lengthOf(step)
    lengths[place] = length === 'hold' ? Infinity : Math.max(0, length)
    total += lengths[place]
    ends[place] = total
  })
  const clock = createClock()
  const kept = new Float64Array(3)
  const tableau: Tableau = { show: 'mass', count: mass, zoom: 0, spread: 1, dim: 0 }
  // What a view's beat writes of the tableau when only its view is asked for, which nothing reads
  const aside: Tableau = { show: 'mass', count: mass, zoom: 0, spread: 1, dim: 0 }
  let done = steps.length === 0

  // The step at the tick in hand and how far through it: a step plays from the tick after the last one ended to
  // its own last tick, where it stands at 1, so each step's end is drawn. A step of no length is passed over
  function locate(): void {
    const tick = kept[at.tick]
    let step = 0
    while (step < steps.length - 1 && (tick > ends[step] || lengths[step] === 0)) step++
    const start = step > 0 ? ends[step - 1] : 0
    const length = lengths[step]
    kept[at.step] = step
    kept[at.u] = length === Infinity || length === 0 ? 1 : Math.min(1, Math.max(0, (tick - start) / length))
  }

  // The tableau at the tick in hand: neutral, the mass as it was carried in, and then each beat of the step
  // writes its own fields over it
  function write(): void {
    tableau.show = 'mass'
    tableau.count = mass
    tableau.zoom = 0
    tableau.spread = 1
    tableau.dim = 0
    const step = steps[kept[at.step]]
    if (!step) return
    for (let place = 0; place < step.beats.length; place++) {
      const beat = step.beats[place]
      kindOf(beat)?.write(beat, kept[at.u], mass, tableau)
    }
  }

  locate()
  write()

  return {
    get tick() {
      return kept[at.tick]
    },
    get alpha() {
      return done ? 0 : clock.alpha
    },
    tableau,
    get done() {
      return done
    },
    advance(seconds) {
      if (done) return 0
      const ticks = clock.take(seconds, mostSteps)
      let taken = 0
      while (taken < ticks && !done) {
        kept[at.tick] += 1
        taken += 1
        if (kept[at.tick] >= total) done = true
      }
      if (taken > 0) {
        locate()
        write()
      }
      return taken
    },
    skip() {
      done = true
    },
    steps,
    get step() {
      return kept[at.step]
    },
    get u() {
      return kept[at.u]
    },
    viewOf(beat) {
      const one = steps[kept[at.step]]?.beats[beat]
      if (!one) return null
      return kindOf(one)?.write(one, kept[at.u], mass, aside) ?? null
    },
  }
}
