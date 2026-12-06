import { createClock, tickLength } from './clock.ts'
import type { CueLog } from './cues.ts'
import { createCues } from './cues.ts'
import { gridOf } from './grid.ts'
import type { JourneyRule } from './journeyRules/journeyRule.ts'
import { numbersFor } from './kind.ts'
import type { DeepPartial, Shown } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import { validateLevel } from './level.ts'
import { courseLength, travelled } from './phases/advance.ts'
import { resultOf } from './phases/finish.ts'
import { halfDepth, muster } from './phases/form.ts'
import { pilot } from './pilot.ts'
import { createRandom } from './random.ts'
import { kinds as registered } from './registry.ts'
import type { JourneyRuleId, Kinds } from './registry.ts'
import type { StepContext } from './step.ts'
import { phases, step } from './step.ts'
import type { Tuning } from './tuning.ts'
import { gatherTuning, mergeTuning } from './tuning.ts'
import type { World } from './world.ts'
import { createWorld, spawn } from './world.ts'

// What whoever is playing asks for, a tick at a time
export interface Intent {
  // Where across the strip to steer to: -1 its left wall and 1 its right. It stays when let go
  steer: number
  // -1 to 1, and 0 when let go
  pace: number
}

export interface RunOptions {
  seed: number
  // 'worst' steers towards the worst in reach
  pilot?: boolean | 'worst'
  // The journey's own rules. One not built yet is passed over
  rules?: readonly JourneyRuleId[]
  // What they bring, by rule id
  carried?: Carried
  // The game's numbers. The level's own are laid over them, and both over the core's
  tuning?: DeepPartial<Tuning>
  // The game's words, laid over a kind's own names
  words?: Readonly<Record<string, string>>
  // The most bodies the run holds
  bodyCap?: number
  // The count the run starts at
  mass?: number
  // The sight the run starts with
  sight?: number
  // The registry's tables, unless a test hands its own
  kinds?: Kinds
}

export type Carried = Readonly<Record<string, unknown>>

export interface Result {
  finished: boolean
  count: number
  stars: 0 | 1 | 2 | 3
  ticks: number
  // The run's progress when it ended, 0 to 1 along its course
  progress: number
}

// One play of a level: its world, its clock, its cues and its seed. It plays a level over any tables, so a
// game's level and a test's own are played alike
export interface Run {
  readonly level: BuiltLevel<Specs>
  readonly seed: number
  // Only a step writes it
  readonly world: World
  // What its rules show for this run, in the game's words: what was carried in, and what the level has added
  shows(): readonly Shown[]
  readonly cues: CueLog
  // Fixed steps taken: the game's clock, which goes on after the result
  readonly tick: number
  // 0 to 1 past the last step, for the drawing to mix the last two by
  readonly alpha: number
  readonly count: number
  // 0 to 1 along the level's course: the strip, or out to a turn and back to its finish
  readonly progress: number
  readonly pace: number
  // Set once
  readonly result: Result | null
  // Takes the seconds as whole steps, a few at most, and gives how many it took. The only way a run moves
  advance(seconds: number, intent: Intent): number
  // What its rules let the player keep, once it has a result, already in the game's words
  offer(): readonly Shown[]
  // What its rules carry on
  carry(chosen: string | null): Carried
}

// How far apart the bodies of a group stand as a level is laid out
const apart = 0.42

// A journey rule in play, with what it brought to this run
interface Held {
  readonly id: JourneyRuleId
  readonly rule: JourneyRule<unknown, object>
  readonly carried: unknown
}

// The context as the run holds it: the time a step takes changes with the pace
interface Stepping extends StepContext {
  dt: number
}

// Lays the level's streams of pickups and its groups of bodies into the world's crowds, which start empty. A
// crowd takes no more than it is made to hold, and the bodies no more than the cap: where the level places more,
// every group is thinned alike, so the level keeps its shape
function lay(world: World, level: BuiltLevel<Specs>, bodyCap: number): void {
  const play = level.play
  for (const stream of play.pickups ?? []) {
    // Counted, not summed, so that a spacing with a fraction places the last of a stream as surely as the first
    const last = Math.floor((stream.s[1] - stream.s[0]) / stream.every + 1e-9)
    for (let place = 0; place <= last; place++) spawn(world.pickups, stream.s[0] + place * stream.every, stream.x, stream.value, stream.type ?? 0)
  }

  const groups = play.bodies ?? []
  const cast = Object.keys(play.cast ?? {})
  let placed = 0
  for (const group of groups) placed += group.count
  const room = Math.max(0, Math.min(bodyCap, world.bodies.capacity))
  const share = placed > room ? room / placed : 1
  groups.forEach((group, place) => {
    const member = play.cast?.[group.cast]
    if (!member) return
    const count = Math.floor(group.count * share)
    const abreast = Math.max(1, Math.floor(group.width / apart) + 1)
    const deep = Math.ceil(count / abreast)
    let standing = 0
    for (let body = 0; body < count; body++) {
      const row = Math.floor(body / abreast)
      const inRow = row === deep - 1 ? count - row * abreast : abreast
      const s = group.s + (row - (deep - 1) / 2) * apart
      const x = group.x + (body - row * abreast - (inRow - 1) / 2) * apart
      if (spawn(world.bodies, s, x, member.strength, cast.indexOf(group.cast), place) >= 0) standing += member.strength
    }
    world.groups.set([standing, group.s, group.x], place * 3)
  })
}

// A run of a level, ready for its first step. A level with a fault is not played: its faults are thrown, in words
export function createRun(level: BuiltLevel<Specs>, options: RunOptions): Run {
  const kinds = options.kinds ?? registered
  const faults = validateLevel(level, kinds)
  if (faults.length > 0) throw new Error(`The level '${level.id}' cannot be played. ${faults.join(' ')}`)

  const play = level.play
  // The core's numbers, with those of the tables handed, then the game's, then the level's
  const tuning = mergeTuning(options.kinds ? gatherTuning(options.kinds) : undefined, options.tuning, play.tuning)
  const words = options.words
  const naming = { kinds, name: (id: string, own: string): string => (words && Object.hasOwn(words, id) ? words[id] : own) }
  const world = createWorld(level, tuning, naming)
  const cues = createCues(world)
  const clock = createClock()
  const own: Intent = { steer: 0, pace: 0 }
  const context: Stepping = { ...naming, level, tuning, rules: options.rules ?? [], random: createRandom(options.seed), cues, intent: own, dt: tickLength }
  const seek = options.pilot === 'worst' ? 'worst' : options.pilot ? 'best' : null

  lay(world, level, options.bodyCap ?? Infinity)
  // The units' grid is made here, so that no step makes it. The bodies' is made by their own phase, below
  gridOf(world.units, play.strip)

  // Each of the journey's rules that is built shapes the start from what it brings: what was carried to this
  // level, made whole, or what a new journey carries
  const held: Held[] = []
  for (const id of context.rules) {
    const rule = Object.hasOwn(kinds.journeyRules, id) ? kinds.journeyRules[id] : undefined
    if (!rule?.built) continue
    const carried = options.carried && Object.hasOwn(options.carried, id) ? rule.parse(options.carried[id]) : rule.fresh()
    held.push({ id, rule, carried })
    rule.begin?.(world, carried, numbersFor(tuning, 'journeyRules', id), context)
  }
  if (options.mass !== undefined) world.count = Math.max(1, Math.floor(options.mass))
  if (options.sight !== undefined) world.sight = options.sight
  muster(world, context, world.centre.s, world.centre.x, 0)
  // The depth the mass is followed by starts whole, at what the mass measures as it is drawn up
  world.depth.fill(halfDepth(world))

  // Each phase, and the level's verb where it is built, makes what it keeps of this world from one tick to the
  // next: here, once, with the world laid and the mass drawn up, so that the first tick makes none of it
  for (const phase of phases) phase.begin?.(world, context)
  const verbs: Kinds['verbs'] = kinds.verbs
  const verb = play.verb && Object.hasOwn(verbs, play.verb.kind) ? verbs[play.verb.kind] : undefined
  if (play.verb && verb?.built) verb.begin?.(world, play.verb, numbersFor(tuning, 'verbs', play.verb.kind), context)

  return {
    level,
    seed: options.seed,
    world,
    cues,
    get tick() {
      return world.tick
    },
    get alpha() {
      return clock.alpha
    },
    get count() {
      return world.count
    },
    get progress() {
      return Math.max(0, Math.min(1, travelled(world, play) / courseLength(play)))
    },
    get pace() {
      return world.pace
    },
    get result() {
      return resultOf(world)
    },
    advance(seconds, intent) {
      const ticks = clock.take(seconds, tuning.maxSteps)
      for (let taken = 0; taken < ticks; taken++) {
        if (seek && !resultOf(world)) pilot(world, context, seek, own)
        else if (!seek) {
          own.steer = intent.steer
          own.pace = intent.pace
        }
        context.dt = tickLength * world.pace
        step(world, context)
      }
      return ticks
    },
    shows() {
      return held.flatMap(({ rule, carried }) => rule.shows?.(carried, naming, world) ?? [])
    },
    offer() {
      const result = resultOf(world)
      if (!result) return []
      return held.flatMap(({ rule }) => rule.offer?.(world, result, context) ?? [])
    },
    carry(chosen) {
      const result = resultOf(world)
      const carried: Record<string, unknown> = {}
      for (const { id, rule, carried: brought } of held) {
        carried[id] = result && rule.end ? rule.end(brought, world, result, chosen, numbersFor(tuning, 'journeyRules', id)) : brought
      }
      return carried
    },
  }
}

// A run played to its result, with the pilot unless the options say otherwise. Every level ends, since one that
// has not by its limit ends unfinished
export function playThrough(level: BuiltLevel<Specs>, options: RunOptions): Result {
  const run = createRun(level, { ...options, pilot: options.pilot ?? true })
  const intent: Intent = { steer: 0, pace: 0 }
  let result = run.result
  while (!result) {
    run.advance(tickLength, intent)
    result = run.result
  }
  return result
}
