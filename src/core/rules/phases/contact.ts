import { gridOf } from '../grid.ts'
import type { Phase, StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { charge, hurt, settle } from './bodies.ts'

interface ContactNumbers {
  // What a meeting leaves of the mass's advance while it lasts: 1 slows nothing
  slow: number
  // A factor on what a touch costs the mass
  toll: number
  // A factor on what a touch costs whatever touched the mass
  thorn: number
  // How near a unit and a body must come to touch
  reach: number
}

// A trade, one for one: the mass and a body each lose what the other has, as far as either can pay. The toll
// scales what the mass pays and the thorn what the body does, so a mass may come to pay less for a touch, or
// to make a touch cost more. It is the phase's own answer to a touch, for a verb to give as its own
export function trade(world: World, body: number, context: StepContext): void {
  const numbers = context.tuning.phases.contact
  const bodies = world.bodies
  const s = bodies.s[body]
  const x = bodies.x[body]
  // The size of the exchange: all the body has, or all the mass can pay for
  const traded = Math.min(bodies.strength[body] / numbers.thorn, world.count / numbers.toll)
  if (!(traded > 0)) return
  charge(world, context, traded * numbers.toll, s, x)
  hurt(world, context, body, traded * numbers.thorn)
}

// The same trade with a blocker the mass has come to: the mass pays for what is left of its count, as far as it
// can, and the blocker's count falls by what was paid for
export function spend(world: World, blocker: number, context: StepContext): void {
  const numbers = context.tuning.phases.contact
  const state = world.blockers[blocker]
  const traded = Math.min(state.count / numbers.thorn, world.count / numbers.toll)
  if (!(traded > 0)) return
  charge(world, context, traded * numbers.toll, state.s, state.x)
  const left = state.count - traded * numbers.thorn
  state.count = left > 1e-6 ? left : 0
  state.state[3] = world.tick
  context.cues.cue('hit', state.s, state.x, traded * numbers.thorn)
}

// What a scout asks a verb to weigh: one object, written over for each body, so that none is made in a step
const target: { body: number | undefined; blocker: number | undefined } = { body: 0, blocker: undefined }

// The units trail the centre into a swerve, so a way past a body is to be taken a little before the body is
// reached. A scout notes each body again at this many places short of it, an eighth of a second's travel apart,
// each for this small share of what the body is worth: too little to weigh against anything, and enough to
// choose between swerving late and swerving early
const leads = 4
const early = 0.02

// Finds each body that a unit of the mass has come to touch, and asks the level's verb what the touch does. A
// tick in which any unit met a body is a meeting, which slows the next tick's advance by the phase's own
// number. What the touches charge the mass is settled as one loss once they are done, and what a touch gives the
// mass, where its verb gives any, is counted at once
export const contact: Phase<ContactNumbers> = {
  tuning: { slow: 1, toll: 1, thorn: 1, reach: 0.4 },
  run(world, context) {
    const bodies = world.bodies
    // A world that has never held a body has no meeting to find, and nothing of it is written
    if (bodies.spawned === 0) return
    world.meeting = false
    if (bodies.count === 0 || world.count <= 0) return
    const play = context.level.play
    const spec = play.verb
    if (!spec) return
    const table = context.kinds.verbs
    const kind = Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    if (!kind?.built || !kind.touch) return
    const reach = context.tuning.phases.contact.reach

    // Where the mass stands, so that only a body near it is looked up
    const units = world.units
    let low = Infinity
    let high = -Infinity
    let left = Infinity
    let right = -Infinity
    for (let row = 0; row < units.count; row++) {
      if (units.s[row] < low) low = units.s[row]
      if (units.s[row] > high) high = units.s[row]
      if (units.x[row] < left) left = units.x[row]
      if (units.x[row] > right) right = units.x[row]
    }

    // The units' grid is laid once, from where they stand as the touches begin, and every touch of the tick is
    // looked up in it: what a touch charges leaves the units as they stand until the touches are settled, and
    // what a touch gives musters them at once
    const grid = gridOf(units, play.strip)
    let laid = false
    for (let row = bodies.count - 1; row >= 0; row--) {
      const s = bodies.s[row]
      const x = bodies.x[row]
      if (s < low - reach || s > high + reach || x < left - reach || x > right + reach) continue
      if (!laid) {
        grid.fill(units)
        laid = true
      }
      const unit = grid.nearest(s, x, reach)
      if (unit < 0) continue
      world.meeting = true
      kind.touch(world, unit, row, context)
      if (world.count <= 0) break
    }
    settle(world, context)
  },
  scout(world, outlook, context) {
    const bodies = world.bodies
    if (bodies.count === 0) return
    const play = context.level.play
    const spec = play.verb
    if (!spec) return
    const table = context.kinds.verbs
    const kind = Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    if (!kind?.built || !kind.touch || !kind.weigh) return
    const centre = world.centre
    const reach = context.tuning.phases.contact.reach

    // A body is touched by any unit, so to the centre it is as wide as the mass, about where the mass stands
    const units = world.units
    let low = centre.x
    let high = centre.x
    for (let row = 0; row < units.count; row++) {
      if (units.x[row] < low) low = units.x[row]
      if (units.x[row] > high) high = units.x[row]
    }
    const off = (low + high) / 2 - centre.x
    const width = high - low + 2 * reach
    const heading = world.heading
    const stride = (play.speed * world.pace * world.flow) / 8
    target.blocker = undefined
    for (let row = 0; row < bodies.count; row++) {
      // Only a body that stands the way the mass is heading, within the scout's reach, can be met by steering
      const before = (bodies.s[row] - centre.s) * heading
      if (before < 0 || before > outlook.reach) continue
      target.body = row
      const worth = kind.weigh(world, spec, target)
      if (worth === 0) continue
      outlook.note(bodies.s[row], bodies.x[row] - off, width, worth)
      for (let lead = 1; lead <= leads; lead++) outlook.note(bodies.s[row] - heading * lead * stride, bodies.x[row] - off, width, worth * early)
    }
  },
}
