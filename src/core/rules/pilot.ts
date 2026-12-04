import type { Play, Specs } from './level.ts'
import { ahead } from './phases/advance.ts'
import type { Intent } from './run.ts'
import type { StepContext } from './step.ts'
import { phases } from './step.ts'
import type { World } from './world.ts'

// What a scout writes for the pilot: each thing the mass would meet, where it stands, and what meeting it would
// give or cost
export interface Outlook {
  // How far along the strip a scout looks, in the strip's units, which sight shortens
  readonly reach: number
  // A thing at s and x, this wide across the strip. worth is the count that meeting it would give, or would
  // cost where it is below 0
  note(s: number, x: number, width: number, worth: number): void
}

// The pilot plans over the time ahead in beats, each this many seconds, and looks this many beats ahead at the
// most. A beat is long enough for the centre to cross a few of the places below, so a plan may swerve
const beat = 0.125
const beats = 40

// The places across the strip a plan may hold, evenly spaced from its left edge to its right, with one on its
// middle line. A place is reckoned from the middle, so that the middle one stands at 0 exactly: a wall on the
// middle line then has it on its right, with a mass that is not steered
const places = 25
const middle = (places - 1) / 2

// What a thing that would empty the mass is taken to cost, whatever the count: more than anything gives
const fatal = 1e9

// A plan reckons with this many walls at the most, and takes any others for open
const mostWalls = 30

// Nothing is made in a step, so the plan is kept here and written over each time: what each place is worth in
// each beat, the best that can be had from there on, and which side of each shut wall each place stands on
const worth = new Float64Array(beats * places)
const best = new Float64Array(beats * places)
const sides = new Int32Array(beats * places)

// The look in hand, which the scouts' notes are laid by. Its numbers are kept on one object, and not in
// variables of this file, since a number with a fraction that is written to such a variable is made anew on the
// heap at every write
let seen: World | null = null
let course: Play<Specs> | null = null
const look = {
  // How far the mass travels in a beat, how many beats the look holds, and -1 where the pilot seeks the worst
  stride: 1,
  held: 0,
  sign: 1,
  // The stretch of the strip last read
  low: 0,
  high: 0,
}

const outlook = {
  reach: 0,
  note(s: number, x: number, width: number, value: number): void {
    if (!seen || !course) return
    const off = ahead(seen, course, s)
    if (off < 0 || off >= outlook.reach) return
    const at = Math.min(look.held - 1, Math.floor(off / look.stride))
    const step = course.strip.width / (places - 1)
    const counted = (value <= -seen.count ? -fatal : value) * look.sign
    const first = Math.max(0, Math.ceil((x - width / 2) / step + middle - 1e-9))
    const last = Math.min(places - 1, Math.floor((x + width / 2) / step + middle + 1e-9))
    for (let place = first; place <= last; place++) worth[at * places + place] += counted
  },
}

// Reads the stretch of the strip the mass passes between one distance on along its course and another. Where
// the mass stands after each distance is worked out here in place, and not by a function that gives it back: a
// number with a fraction that a function gives back may be made anew on the heap
function stretch(world: World, play: Play<Specs>, from: number, to: number): void {
  const here = world.centre.s
  const turn = play.turn
  let a = here - from
  let b = here - to
  if (world.heading === 1) {
    a = turn && here + from > turn.at ? 2 * turn.at - here - from : here + from
    b = turn && here + to > turn.at ? 2 * turn.at - here - to : here + to
  }
  look.low = Math.min(a, b)
  look.high = Math.max(a, b)
  // A stretch that holds the turn reaches up to it
  if (turn && world.heading === 1 && here + from < turn.at && here + to > turn.at) look.high = turn.at
}

// Which side of each shut wall of the stretch last read a place across the strip stands on, as one number: two
// places with the same number have no shut wall between them there. A place on a wall's own line counts as on
// its right, as where the lanes are read
function sideOf(world: World, play: Play<Specs>, x: number): number {
  const walls = play.strip.walls
  let bits = 0
  for (let wall = 0; wall < walls.length && wall < mostWalls; wall++) {
    if (world.walls[wall].open || look.high < walls[wall].s[0] || look.low > walls[wall].s[1]) continue
    if (x >= walls[wall].x) bits |= 1 << wall
  }
  return bits
}

// Steers for a run with nobody at it: towards the best in reach and away from the worst, or, seeking the worst,
// the other way about, to show that a level can be lost. It writes what it chooses into the intent.
//
// Every phase's scout notes what the mass would meet. The pilot lays each note in the beat the mass would reach
// it in, over the places across the strip it covers, and then works back from the furthest beat to the nearest:
// what a place is worth in a beat is what is met there, and the best of the places that can be reached from it
// in the next, which the steering rate and the shut walls limit. It steers for the best place of the first beat.
// A count is reckoned as it stands now, so a gate that multiplies is worth what it would give today
export const pilot: (world: World, context: StepContext, seek: 'best' | 'worst', intent: Intent) => void = (world, context, seek, intent) => {
  const play = context.level.play
  const centre = world.centre
  const step = play.strip.width / (places - 1)
  const across = context.tuning.phases.steer.rate * beat
  const swerve = Math.floor(across / step + 1e-9)

  const stride = Math.max(1e-6, play.speed * world.pace * world.flow * beat)
  outlook.reach = Math.min(world.sight, stride * beats)
  const held = Math.max(1, Math.min(beats, Math.ceil(outlook.reach / stride)))
  look.stride = stride
  look.held = held
  look.sign = seek === 'worst' ? -1 : 1
  seen = world
  course = play
  worth.fill(0, 0, held * places)
  for (let phase = 0; phase < phases.length; phase++) phases[phase].scout?.(world, outlook, context)
  seen = null
  course = null

  // A move into a beat is one the shut walls allow that the mass passes in that beat or in the one before
  if (play.strip.walls.length === 0) sides.fill(0, 0, held * places)
  else {
    for (let at = 0; at < held; at++) {
      stretch(world, play, Math.max(0, at - 1) * stride, (at + 1) * stride)
      for (let place = 0; place < places; place++) sides[at * places + place] = sideOf(world, play, (place - middle) * step)
    }
  }

  // From the furthest beat back to the nearest
  for (let at = held - 1; at >= 0; at--) {
    for (let place = 0; place < places; place++) {
      let onward = 0
      if (at + 1 < held) {
        const next = (at + 1) * places
        const side = sides[next + place]
        // Staying is taken unless a move is better, and of two moves as good the one towards the middle
        onward = best[next + place]
        for (let off = 1; off <= swerve; off++) {
          const inward = place < middle ? place + off : place - off
          const outward = place < middle ? place - off : place + off
          if (inward >= 0 && inward < places && sides[next + inward] === side && best[next + inward] > onward) onward = best[next + inward]
          if (outward >= 0 && outward < places && sides[next + outward] === side && best[next + outward] > onward) onward = best[next + outward]
        }
      }
      best[at * places + place] = worth[at * places + place] + onward
    }
  }

  // The best place of the first beat that the centre can reach, and of places as good the nearest: the pilot
  // holds its line until a move is needed, which the plan leaves it the time for. Where a wall leaves it no
  // place, the intent stays as it was
  stretch(world, play, 0, stride)
  const side = sideOf(world, play, centre.x)
  let chosen = -1
  let apart = Infinity
  for (let place = 0; place < places; place++) {
    const gap = Math.abs((place - middle) * step - centre.x)
    if (gap > Math.max(across, step / 2) + 1e-9 || sides[place] !== side) continue
    if (chosen >= 0 && (best[place] < best[chosen] || (best[place] === best[chosen] && gap >= apart))) continue
    chosen = place
    apart = gap
  }
  if (chosen >= 0) intent.steer = (chosen - middle) / middle
  intent.pace = 0
}
