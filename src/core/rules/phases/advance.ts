import type { Play, Specs } from '../level.ts'
import type { Phase } from '../step.ts'
import type { World } from '../world.ts'

// A level's course is the way its mass travels: along the strip to its far end, or, in a run back, out to the
// turn and back to the finish. What follows measures along the course, so that a run and a run back are read
// alike by whatever asks how far the mass has come and how far off a thing is

// How long the course is
export function courseLength(play: Play<Specs>): number {
  return play.turn ? 2 * play.turn.at - play.turn.to : play.strip.length
}

// How far along its course the mass has come
export function travelled(world: World, play: Play<Specs>): number {
  return play.turn && world.heading === -1 ? 2 * play.turn.at - world.centre.s : world.centre.s
}

// Whether the mass stands at the end of its course
export function arrived(world: World, play: Play<Specs>): boolean {
  if (play.turn) return world.heading === -1 && world.centre.s <= play.turn.to
  return world.centre.s >= play.strip.length
}

// How far along its course the mass has still to go before it passes a place on the strip, or -1 where it will
// not pass it again. Before a turn, a place behind the mass and no nearer the start than the finish is one it
// passes on the way back
export function ahead(world: World, play: Play<Specs>, s: number): number {
  const here = world.centre.s
  const turn = play.turn
  if (world.heading === 1) {
    if (s >= here) return turn && s > turn.at ? -1 : s - here
    return turn && s >= turn.to ? 2 * turn.at - here - s : -1
  }
  return s <= here && (!turn || s >= turn.to) ? here - s : -1
}

// Where a boss in play keeps, among its own four numbers, whether the mass has halted for it
const halted = 0

// What a meeting leaves of the mass's advance: the number is kept by the phase that finds the meetings, and
// until that phase holds one a meeting slows nothing
function slowed(numbers: object): number {
  return 'slow' in numbers && typeof numbers.slow === 'number' ? numbers.slow : 1
}

interface AdvanceNumbers {
  // In a stand, how far ahead of its foremost unit the mass stops short of a boss in play
  meet: number
}

// Moves the centre along the course at the level's speed, in the world's seconds, so the pace scales it. It
// turns a run back at its turn, halts a stand short of a boss, and keeps each blocker that rides at its distance
export const advance: Phase<AdvanceNumbers> = {
  tuning: { meet: 4 },
  run(world, context) {
    const play = context.level.play
    const centre = world.centre

    // A mass that is gone advances no further
    if (world.count > 0) {
      let move = play.speed * context.dt * world.flow * (world.meeting ? slowed(context.tuning.phases.contact) : 1)

      // A stand's halt. Once the mass has stopped for a boss it stays where it stopped until that boss is gone,
      // though its own foremost unit falls back: the ground of a stand keeps still
      const boss = world.boss
      if (play.stand && boss) {
        if (boss.state[halted] !== 0) move = 0
        else {
          let foremost = centre.s
          const units = world.units
          for (let row = 0; row < units.count; row++) if (units.s[row] > foremost) foremost = units.s[row]
          const room = boss.s - context.tuning.phases.advance.meet - foremost
          if (move >= room) {
            move = Math.max(0, room)
            boss.state[halted] = 1
          }
        }
      }

      if (move > 0) {
        const turn = play.turn
        if (world.heading === 1) {
          centre.s += move
          if (turn) {
            // The mass stops at the turn and what is left of this tick's advance is dropped, so every run turns
            // at the one place
            if (centre.s >= turn.at) {
              centre.s = turn.at
              world.heading = -1
              world.turned = world.tick
              context.cues.cue('turn', centre.s, centre.x, 0)
            }
          } else if (centre.s > play.strip.length) centre.s = play.strip.length
        } else {
          centre.s -= move
          const end = turn ? turn.to : 0
          if (centre.s < end) centre.s = end
        }
      }
    }

    // A blocker that rides keeps its distance ahead of the centre, past the strip's end if need be
    const blockers = play.blockers
    if (blockers) {
      for (let place = 0; place < blockers.length; place++) {
        if (blockers[place].rides) world.blockers[place].s = centre.s + blockers[place].s
      }
    }
  },
}
