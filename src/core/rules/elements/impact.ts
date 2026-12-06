import type { Level, Specs } from '../level.ts'
import { charge, hurt, settle } from '../phases/bodies.ts'
import { holds } from '../strip.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { longAgo } from '../world.ts'
import type { Element } from './element.ts'

interface ImpactSpec {
  // Where it lands. Where no place is given it lands where the mass's centre will stand when it strikes, as a
  // boss's attack does
  readonly at?: { readonly s: number; readonly x: number }
  // The ring's radius, and the world's seconds it is warned for, where the level sets them for itself
  readonly radius?: number
  readonly warn?: number
  // For one placed by the level that comes again: the world's seconds after a strike before it warns anew
  readonly every?: number
}

interface ImpactNumbers {
  radius: number
  warn: number
  // The world's seconds the strike stands marked for once it has fallen
  shown: number
}

// Where an impact keeps, among its own four numbers, the world's seconds at which its stage last changed, and
// how much of its warning has passed, 0 to 1, which its drawing reads
const begun = 0
const passed = 1

// Those four numbers are kept to about seven figures, so a time read back from them may be a few millionths of a
// second off: a span is taken as reached within this, far under a tick
const near = 1e-4

// Where the ring lands: the place the level gives, or where the mass's centre will stand once the warning is
// over, along its course and inside the strip
function aim(world: World, hazard: number, spec: ImpactSpec, warn: number, context: StepContext): void {
  const state = world.hazards[hazard]
  const play = context.level.play
  if (spec.at) {
    state.s = spec.at.s
    state.x = spec.at.x
    return
  }
  const centre = world.centre
  let s = centre.s + world.heading * play.speed * world.flow * warn
  const turn = play.turn
  if (turn && world.heading === 1 && s > turn.at) s = 2 * turn.at - s
  if (turn && world.heading === -1 && s < turn.to) s = turn.to
  state.s = Math.max(0, Math.min(play.strip.length, s))
  const edge = play.strip.width / 2
  state.x = Math.max(-edge, Math.min(edge, centre.x))
}

// The strike: everything that stands inside the ring. Each unit costs the mass its strength, by the elements'
// drain, unless the mass is shielded, and each body is hurt by all it has. It gives what the mass paid
function strike(world: World, hazard: number, radius: number, context: StepContext): number {
  const state = world.hazards[hazard]
  const reach = radius * radius
  const units = world.units
  let taken = 0
  for (let row = 0; row < units.count; row++) {
    const ds = units.s[row] - state.s
    const dx = units.x[row] - state.x
    if (ds * ds + dx * dx <= reach) taken += units.strength[row]
  }
  const paid = world.shield > 0 ? 0 : Math.min(world.count, taken * context.tuning.phases.elements.drain)
  if (paid > 0) charge(world, context, paid, state.s, state.x)
  const bodies = world.bodies
  for (let row = bodies.count - 1; row >= 0; row--) {
    const ds = bodies.s[row] - state.s
    const dx = bodies.x[row] - state.x
    if (ds * ds + dx * dx <= reach) hurt(world, context, row, bodies.strength[row])
  }
  context.cues.cue('strike', state.s, state.x, paid)
  settle(world, context)
  return paid
}

// An impact: a ring marked on the strip, then the strike. It is warned for at least its set time, in the
// world's seconds, so the pace scales the warning as it scales everything timed. Placed by a level it lands
// where the level says, when its window opens, and comes again where it says every so often; as a boss's attack
// it lands where the mass's centre will be, each time the boss begins it
export const impact: Element<ImpactSpec, ImpactNumbers> = {
  built: true,
  tuning: { radius: 1.5, warn: 1.5, shown: 0.3 },
  footprint: 'ring',
  step(world, hazard, spec, numbers, context) {
    const state = world.hazards[hazard]
    const warn = spec.warn ?? numbers.warn
    const radius = spec.radius ?? numbers.radius
    switch (state.stage) {
      case 'waiting': {
        // Not yet warned of, or come round again
        const again = spec.every !== undefined && state.since !== longAgo && world.time - state.state[begun] >= spec.every - near
        if (state.since !== longAgo && !again) return
        aim(world, hazard, spec, warn, context)
        state.width = state.length = 2 * radius
        state.stage = 'warning'
        state.since = world.tick
        state.state[begun] = world.time
        state.state[passed] = Math.min(1, context.dt / warn)
        context.cues.cue('warn', state.s, state.x, warn)
        return
      }
      case 'warning': {
        // The warning has stood for its time once the world's seconds since it began reach it, so the strike
        // falls no sooner than the warning's own length after the tick that warned of it
        if (world.time - state.state[begun] < warn - near) {
          state.state[passed] = Math.min(1, (world.time + context.dt - state.state[begun]) / warn)
          return
        }
        strike(world, hazard, radius, context)
        state.stage = 'striking'
        state.since = world.tick
        state.state[begun] = world.time
        state.state[passed] = 1
        return
      }
      case 'striking': {
        if (world.time - state.state[begun] < numbers.shown - near) return
        state.stage = spec.every === undefined ? 'done' : 'waiting'
        state.since = world.tick
        state.state[begun] = world.time
        state.state[passed] = 0
        return
      }
      case 'done':
        return
    }
  },
  // What the strike would take were the ring to land on the mass's centre: the strength of the units that
  // stand within its radius of the centre. Only a ring that is warned of has a cost
  weigh(world, hazard) {
    const state = world.hazards[hazard]
    if (state.stage !== 'warning') return 0
    const radius = state.width / 2
    const reach = radius * radius
    const units = world.units
    const centre = world.centre
    let taken = 0
    for (let row = 0; row < units.count; row++) {
      const ds = units.s[row] - centre.s
      const dx = units.x[row] - centre.x
      if (ds * ds + dx * dx <= reach) taken += units.strength[row]
    }
    return -Math.min(world.count, taken)
  },
  validate(spec, level: Level<Specs>) {
    const faults: string[] = []
    if (spec.radius !== undefined && !(spec.radius > 0)) faults.push(`An impact's radius, ${spec.radius}, is not above 0.`)
    if (spec.warn !== undefined && !(spec.warn > 0)) faults.push(`An impact's warning, ${spec.warn} seconds, is not above 0.`)
    if (spec.every !== undefined && !(spec.every > 0)) faults.push(`An impact comes again every ${spec.every} seconds, which is not above 0.`)
    if (spec.at && level.play && !holds(level.play.strip, spec.at.s, spec.at.x)) faults.push(`An impact lands at ${spec.at.s}, ${spec.at.x}, off the strip.`)
    return faults
  },
}
