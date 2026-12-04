import { numbersFor } from '../kind.ts'
import type { Phase, StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { muster } from './form.ts'

interface GatesNumbers {
  // A factor on what a gate gives
  gain: number
  // How much of a faster pace a gate pays: at 1, a gate taken at twice the pace gives twice as much
  pays: number
}

// What a product of a whole number and a factor may fall short of the whole number it stands for
const slack = 1e-6

// The count a gate would leave were it taken now. What a gate gives is scaled by the phase's gain and by a pace
// above the level's own; what it takes is left as it is, and is nothing while the mass is shielded
function after(world: World, context: StepContext, place: number): number {
  const gate = context.level.play.gates[place]
  const table = context.kinds.gates
  const kind = Object.hasOwn(table, gate.kind) ? table[gate.kind] : undefined
  if (!kind?.built) return world.count
  const before = world.count
  const sum = Math.max(0, Math.floor(kind.apply(before, gate, numbersFor(context.tuning, 'gates', gate.kind))))
  if (sum > before) {
    const numbers = context.tuning.phases.gates
    const paid = world.pace > 1 ? 1 + numbers.pays * (world.pace - 1) : 1
    return before + Math.floor((sum - before) * numbers.gain * paid + slack)
  }
  return sum < before && world.shield > 0 ? before : sum
}

// Whether every way the gate is offered in has it on offer this tick
function offered(world: World, context: StepContext, place: number): boolean {
  const given = context.level.play.gates[place].ways
  if (!given) return true
  const table = context.kinds.gateWays
  for (const id in given) {
    const way = Object.hasOwn(table, id) ? table[id] : undefined
    if (way?.built && way.offered && !way.offered(world, place, given[id], context)) return false
  }
  return true
}

// Takes each gate the centre crosses, whichever way it is heading, once. A gate that raises the count queues
// gate with what it gave, one that leaves it queues gate with nothing, and one that lowers it queues loss with
// what it took. The units a gate adds start at the gate
export const gates: Phase<GatesNumbers> = {
  tuning: { gain: 1, pays: 1 },
  run(world, context) {
    if (world.count <= 0) return
    const list = context.level.play.gates
    const centre = world.centre
    const kinds = context.kinds.gates
    const ways = context.kinds.gateWays
    for (let place = 0; place < list.length; place++) {
      const gate = list[place]
      const state = world.gates[place]
      if (state.taken) continue

      // Where it stands this tick
      const given = gate.ways
      if (given) {
        for (const id in given) {
          const way = Object.hasOwn(ways, id) ? ways[id] : undefined
          if (way?.built && way.move) way.move(world, place, given[id], numbersFor(context.tuning, 'gateWays', id), context)
        }
      }

      // Crossed: the centre came to the gate's place this tick, or passed it, from either side
      if (state.sealed || centre.lastS === state.s || (state.s - centre.lastS) * (state.s - centre.s) > 0) continue
      if (Math.abs(centre.x - state.x) > gate.width / 2 || !offered(world, context, place)) continue
      const kind = Object.hasOwn(kinds, gate.kind) ? kinds[gate.kind] : undefined
      if (!kind?.built) continue

      const before = world.count
      const left = after(world, context, place)
      state.taken = true
      world.count = left
      if (kind.take) kind.take(world, place, gate, numbersFor(context.tuning, 'gates', gate.kind), context)
      if (given) {
        for (const id in given) {
          const way = Object.hasOwn(ways, id) ? ways[id] : undefined
          if (way?.built && way.taken) way.taken(world, place, given[id], context)
        }
      }
      if (left < before) context.cues.cue('loss', state.s, state.x, before - left)
      else context.cues.cue('gate', state.s, state.x, left - before)
      muster(world, context, state.s, state.x, gate.width)
      if (world.count <= 0) return
    }
  },
  scout(world, outlook, context) {
    const list = context.level.play.gates
    for (let place = 0; place < list.length; place++) {
      const state = world.gates[place]
      if (state.taken || state.sealed || Math.abs(state.s - world.centre.s) > outlook.reach) continue
      if (!offered(world, context, place)) continue
      outlook.note(state.s, state.x, list[place].width, after(world, context, place) - world.count)
    }
  },
}
