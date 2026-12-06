import { tickLength } from '../clock.ts'
import { merge, ranks } from '../formation.ts'
import { numbersFor } from '../kind.ts'
import type { Phase, StepContext } from '../step.ts'
import { laneAt } from '../strip.ts'
import type { World } from '../world.ts'
import { remove, spawn } from '../world.ts'

// Nothing is made in a step, so what a step works with is kept here and written over each time
const wanted = new Uint32Array(8)
const stand = new Uint32Array(8)
const lane = { left: 0, right: 0 }
const slot = { s: 0, x: 0 }

// A level that names no formation stands in rows
const byDefault = { kind: 'rows' }
const none = {}

// The turn that fills a stretch most evenly with places taken one after another
const golden = 0.6180339887498949

// A place across the strip kept inside the lane last read, clear of its walls
function inLane(x: number, margin: number): number {
  const left = lane.left + margin
  const right = lane.right - margin
  return left > right ? (lane.left + lane.right) / 2 : Math.max(left, Math.min(right, x))
}

// Makes the units drawn follow the count: a unit's type is its rank, and the mass holds as many units of each
// rank as the count calls for. Units it has too many of go, and those it lacks are added about the place given,
// spread over the width given and inside that place's lane, so the mass is seen to swell from what fed it. A
// phase that changes the count calls this with the place of the change, and whatever it leaves is followed a
// tick later, at the centre, when the formation is next kept
export function muster(world: World, context: StepContext, s: number, x: number, across: number): void {
  const units = world.units
  ranks(world.count, units.capacity, wanted)
  stand.fill(0)
  for (let row = 0; row < units.count; row++) stand[units.type[row]] += 1
  for (let row = units.count - 1; row >= 0; row--) {
    const rank = units.type[row]
    if (stand[rank] <= wanted[rank]) continue
    remove(units, row)
    stand[rank] -= 1
  }
  let read = false
  for (let rank = 0; rank < wanted.length; rank++) {
    for (let lacking = wanted[rank] - stand[rank]; lacking > 0; lacking--) {
      if (!read) {
        laneAt(context.level.play.strip, world.walls, s, x, lane)
        read = true
      }
      const place = inLane(x + (((units.count * golden) % 1) - 0.5) * across, context.tuning.phases.form.margin)
      if (spawn(units, s, place, merge ** rank, rank) < 0) return
    }
  }
}

// Twice the mean of how far a crowd's rows stand along the strip from a place, by the places given. For a mass
// spread evenly about its centre that is half its depth, and it is measured so since the place of the rearmost
// would jump as one unit is lost
function spread(count: number, places: Float32Array, about: number): number {
  if (count === 0) return 0
  let sum = 0
  for (let row = 0; row < count; row++) sum += Math.abs(places[row] - about)
  return (2 * sum) / count
}

// Half the depth of the mass along the strip, as it stands
export function halfDepth(world: World): number {
  return spread(world.units.count, world.units.s, world.centre.s)
}

interface FormNumbers {
  // How fast a unit closes on its slot: the share of the way it covers each second, as a rate
  ease: number
  // How far a unit keeps from a wall and from the strip's edge: half its own width
  margin: number
  // The most the depth the mass is followed by changes in a second, in the strip's units. The depth measured
  // drops at once when a gate sets new units down at the centre and when a mass that turns folds through itself,
  // and comes back within the second: followed no faster than this, neither moves what is drawn by it
  settle: number
}

// Follows the mass's depth for one tick: where the followed depth stood is kept, and it closes on what is
// measured by no more than the phase's rate allows a tick. The step asks this once its phases have run, and not
// the formation in its own turn, since a phase after it may gain the mass units or lose it some. What is
// measured is the mass as the tick's first frame draws it: every unit it holds now, each where it stood a tick
// ago, and one just gained where it was set down. So the units a tick has gained or lost and the places the rest
// are measured at are of one instant, and a gate's new units move the followed depth from the frame that first
// shows them
export function followDepth(world: World, context: StepContext): void {
  const depth = world.depth
  const most = context.tuning.phases.form.settle * tickLength
  const measured = spread(world.units.count, world.units.lastS, world.centre.lastS)
  depth[0] = depth[1]
  depth[1] += Math.max(-most, Math.min(most, measured - depth[1]))
}

// Keeps the formation: the units follow the count, are carried along the strip with the centre, and each eases
// towards its slot. The slots trail the heading, so the mass re-forms behind its centre when a run back turns,
// and they fit the lane the centre stands in, so the mass stretches through a gap. Easing is in real time, as
// steering is, so a swerve trails the same at any pace
export const form: Phase<FormNumbers> = {
  tuning: { ease: 8, margin: 0.2, settle: 1 },
  run(world, context) {
    const centre = world.centre
    muster(world, context, centre.s, centre.x, 0)
    const units = world.units
    const count = units.count
    if (count === 0) return

    const play = context.level.play
    const numbers = context.tuning.phases.form
    const spec = play.formation ?? byDefault
    const table = context.kinds.formations
    const kind = Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    const formation = kind?.built ? kind : null
    const own = formation ? numbersFor(context.tuning, 'formations', spec.kind) : none

    // The lane the centre stands in is what the formation has to fit
    laneAt(play.strip, world.walls, centre.s, centre.x, lane)
    const left = lane.left + numbers.margin
    const right = lane.right - numbers.margin
    const room = Math.max(0, right - left)

    // How far the slots reach to each side, so that the whole mass is kept inside the lane though the centre
    // stands at its edge
    let low = 0
    let high = 0
    if (formation) {
      for (let row = 0; row < count; row++) {
        formation.slot(row, count, world.spread, room, spec, own, slot)
        if (slot.x < low) low = slot.x
        if (slot.x > high) high = slot.x
      }
    }
    const middle = left - low > right - high ? (left + right - low - high) / 2 : Math.max(left - low, Math.min(right - high, centre.x))

    const carried = centre.s - centre.lastS
    const share = 1 - Math.exp(-numbers.ease * tickLength)
    slot.s = 0
    slot.x = 0
    for (let row = 0; row < count; row++) {
      if (formation) formation.slot(row, count, world.spread, room, spec, own, slot)
      const s = units.s[row] + carried
      const nextS = s + (centre.s + world.heading * slot.s - s) * share
      const nextX = units.x[row] + (middle + slot.x - units.x[row]) * share
      // Each unit keeps to the lane where it stands itself, on the centre's side of any wall
      laneAt(play.strip, world.walls, nextS, centre.x, lane)
      units.s[row] = nextS
      units.x[row] = inLane(nextX, numbers.margin)
    }
  },
}
