import type { CueWriter } from './cues.ts'
import type { Naming } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import { advance } from './phases/advance.ts'
import { blockers } from './phases/blockers.ts'
import { bodies } from './phases/bodies.ts'
import { boss } from './phases/boss.ts'
import { contact } from './phases/contact.ts'
import { elements } from './phases/elements.ts'
import { finish } from './phases/finish.ts'
import { followDepth, form } from './phases/form.ts'
import { gates } from './phases/gates.ts'
import { journeyRules } from './phases/journeyRules.ts'
import { pickups } from './phases/pickups.ts'
import { setPieces } from './phases/setPieces.ts'
import { steer } from './phases/steer.ts'
import { verb } from './phases/verb.ts'
import { walls } from './phases/walls.ts'
import type { Outlook } from './pilot.ts'
import type { Random } from './random.ts'
import type { JourneyRuleId } from './registry.ts'
import type { Intent } from './run.ts'
import type { Tuning } from './tuning.ts'
import type { Crowd, World } from './world.ts'

// What every phase and kind is handed beside the world
export interface StepContext extends Naming {
  // The level in play, read over whatever tables the run was handed: a kind it names is found in them by its id
  readonly level: BuiltLevel<Specs>
  // The run's own copy of the numbers, which a trait may have changed
  readonly tuning: Tuning
  // The journey's own rules, in the order they act. One not built yet is passed over
  readonly rules: readonly JourneyRuleId[]
  readonly random: Random
  readonly cues: CueWriter
  readonly intent: Intent
  // This step in the world's seconds, already scaled by the pace. A kind measures time by this or by the
  // world's time, and by nothing else
  readonly dt: number
}

// One of the fixed parts a step is made of. N is its own numbers, which the tuning gathers
export interface Phase<N extends object = {}> {
  readonly tuning: N
  // Makes what the phase keeps of a world from one tick to the next, which the world has no place for. A run
  // asks it once as it is made, before its first tick, so that no step makes any of it
  begin?(world: World, context: StepContext): void
  run(world: World, context: StepContext): void
  // What the pilot should seek or avoid of what this phase handles, asked of the kinds it calls
  scout?(world: World, outlook: Outlook, context: StepContext): void
}

// Every phase by its name, in the order a step runs them
export const phaseTable = { steer, journeyRules, advance, walls, form, verb, bodies, elements, contact, blockers, gates, pickups, setPieces, boss, finish }

export const phases: readonly Phase[] = Object.values(phaseTable)

function remember(crowd: Crowd): void {
  for (let row = 0; row < crowd.count; row++) {
    crowd.lastS[row] = crowd.s[row]
    crowd.lastX[row] = crowd.x[row]
  }
}

// One tick of the rules: where everything stands is kept as where it stood, each phase runs in its order, the
// depth the mass is followed by moves once, and the tick is counted. A cue queued on the way carries the tick
// the step began at. The list is the step's own unless a test hands another, and the depth is followed whatever
// the list
export function step(world: World, context: StepContext, list: readonly Phase[] = phases): void {
  remember(world.units)
  remember(world.bodies)
  remember(world.shots)
  remember(world.pickups)
  world.centre.lastS = world.centre.s
  world.centre.lastX = world.centre.x
  for (let phase = 0; phase < list.length; phase++) list[phase].run(world, context)
  followDepth(world, context)
  world.tick += 1
  world.time += context.dt
}
