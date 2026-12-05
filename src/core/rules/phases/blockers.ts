import { numbersFor } from '../kind.ts'
import type { Frees } from '../level.ts'
import type { Phase, StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { ahead } from './advance.ts'
import { settle, wake } from './bodies.ts'

// A blocker stands in the way with a count, which falls under the mass's verb. When it reaches nothing the
// blocker is broken, and whatever it held is freed: a gate that was sealed, a wall that was shut, a group of
// bodies that was held. A turn frees what it names the same way. A set piece that either frees is set acting by
// the phase that keeps the set pieces, which reads the tick a blocker broke and the tick the level turned

// Where a blocker keeps, among its own four numbers, the tick after the one in which the mass's verb last had
// it within reach from where the mass stood
const within = 0

// A verb that acts at range says so of each blocker it could reach this tick from where the mass stands,
// whichever lane the mass is in. It is how the pilot knows of a blocker worth lining up with that the mass
// will never come to: one past a turn, or one behind a mass that has turned and fires behind it
export function reaches(world: World, blocker: number): void {
  world.blockers[blocker].state[within] = world.tick + 1
}

// Frees what a broken blocker held, or what a turn wakes
function release(world: World, context: StepContext, frees: Frees | undefined): void {
  if (!frees) return
  const { gates, walls, bodies } = frees
  if (gates) for (let at = 0; at < gates.length; at++) world.gates[gates[at]].sealed = false
  if (walls) {
    for (let at = 0; at < walls.length; at++) {
      const wall = world.walls[walls[at]]
      if (wall.open) continue
      wall.open = true
      wall.since = world.tick
    }
  }
  if (bodies) for (let at = 0; at < bodies.length; at++) wake(world, context, bodies[at])
}

// What breaking a blocker would give the mass as it stands: what each gate it holds shut would add, and what
// each set piece it frees is worth by its own kind's reckoning
function freed(world: World, context: StepContext, frees: Frees | undefined): number {
  if (!frees) return 0
  const play = context.level.play
  let worth = 0
  const gates = frees.gates
  if (gates) {
    const table = context.kinds.gates
    for (let at = 0; at < gates.length; at++) {
      const state = world.gates[gates[at]]
      if (!state.sealed || state.taken) continue
      const gate = play.gates[gates[at]]
      const kind = Object.hasOwn(table, gate.kind) ? table[gate.kind] : undefined
      if (!kind?.built) continue
      const sum = Math.floor(kind.apply(world.count, gate, numbersFor(context.tuning, 'gates', gate.kind)))
      if (sum > world.count) worth += (sum - world.count) * context.tuning.phases.gates.gain
    }
  }
  const pieces = frees.setPieces
  if (pieces && play.setPieces) {
    const table = context.kinds.setPieces
    for (let at = 0; at < pieces.length; at++) {
      const piece = play.setPieces[pieces[at]]
      const kind = Object.hasOwn(table, piece.kind) ? table[piece.kind] : undefined
      if (kind?.built && kind.weigh) worth += kind.weigh(world, pieces[at])
    }
  }
  return worth
}

// What a scout asks a verb to weigh: one object, written over for each blocker, so that none is made in a step
const target: { body: number | undefined; blocker: number | undefined } = { body: undefined, blocker: 0 }

// How many places along the mass's way a blocker within the verb's reach is noted at, a second's travel in
// all, and the share of what breaking it would give that the whole second in its line is taken to be worth:
// enough to hold the line while the verb is at work on it, and too little to pay a loss for
const holds = 8
const held = 0.25

// Has the mass's verb meet each blocker the centre comes to, breaks each whose count is gone and frees what it
// held, frees what a turn wakes on the tick of the turn, and ties again a blocker that is to be tied again,
// at its full count, once every set piece it freed has acted since it broke and stands armed again. A blocker
// that rides is met by the verb at range alone: the mass and the bodies pass it
export const blockers: Phase = {
  tuning: {},
  run(world, context) {
    const play = context.level.play
    if (play.turn?.frees && world.turned === world.tick) release(world, context, play.turn.frees)
    const list = play.blockers
    if (!list || list.length === 0) return

    const spec = play.verb
    const table = context.kinds.verbs
    const kind = spec && Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    const verb = kind?.built ? kind : null
    const centre = world.centre
    for (let place = 0; place < list.length; place++) {
      const data = list[place]
      const state = world.blockers[place]
      if (state.broken) {
        if (!data.again) continue
        const pieces = data.frees?.setPieces
        let ready = pieces !== undefined && pieces.length > 0
        if (pieces) {
          for (let at = 0; at < pieces.length; at++) {
            const piece = world.setPieces[pieces[at]]
            if (piece.stage !== 'armed' || piece.since <= state.since) ready = false
          }
        }
        if (ready) {
          state.count = data.count
          state.broken = false
          state.since = world.tick
        }
        continue
      }

      // Met: the centre came to the blocker's place this tick, or passed it, from either side, within its width
      if (!data.rides && state.count > 0 && world.count > 0 && verb?.meet) {
        const crossed = centre.lastS !== state.s && (state.s - centre.lastS) * (state.s - centre.s) <= 0
        if (crossed && Math.abs(centre.x - state.x) <= state.width / 2) verb.meet(world, place, context)
      }
      if (state.count <= 0) {
        state.count = 0
        state.broken = true
        state.since = world.tick
        context.cues.cue('break', state.s, state.x, data.count)
        release(world, context, data.frees)
      }
    }
    settle(world, context)
  },
  scout(world, outlook, context) {
    const play = context.level.play
    const list = play.blockers
    if (!list || list.length === 0) return
    const spec = play.verb
    const table = context.kinds.verbs
    const kind = spec && Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    const centre = world.centre
    const stride = (play.speed * world.pace * world.flow) / holds
    target.body = undefined
    for (let place = 0; place < list.length; place++) {
      const data = list[place]
      const state = world.blockers[place]
      if (state.broken || Math.abs(state.s - centre.s) > outlook.reach) continue
      const worth = freed(world, context, data.frees)

      // A blocker the mass will come to: what meeting it would cost, by the verb, and what breaking it gives.
      // The two are noted apart, so that a cost the mass could not pay is taken for what it is
      if (!data.rides && ahead(world, play, state.s) >= 0) {
        target.blocker = place
        if (spec && kind?.built && kind.weigh) outlook.note(state.s, state.x, state.width, kind.weigh(world, spec, target))
        if (worth !== 0) outlook.note(state.s, state.x, state.width, worth)
      }

      // A blocker the verb has within reach is worth its line for as long as the verb is at work on it,
      // wherever it stands: it is noted where the mass will stand over the next second
      if (worth !== 0 && state.state[within] === world.tick) {
        for (let hold = 0; hold < holds; hold++) outlook.note(centre.s + world.heading * hold * stride, state.x, state.width, (worth * held) / holds)
      }
    }
  },
}
