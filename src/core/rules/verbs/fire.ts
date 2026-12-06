import { gridOf } from '../grid.ts'
import { reaches } from '../phases/blockers.ts'
import { hurt } from '../phases/bodies.ts'
import { spend, trade } from '../phases/contact.ts'
import type { World } from '../world.ts'
import { remove, spawn } from '../world.ts'
import type { Verb } from './verb.ts'

interface FireSpec {
  // The arc of a shot: how far it flies before it is spent, where the level sets that for itself
  readonly arc?: { readonly range: number }
}

interface FireNumbers {
  // The strength the mass's shots carry in a second, for each one of its count
  rate: number
  // How far a shot flies in a second, along the strip
  speed: number
  // How far a shot flies before it is spent, where the level names no arc
  range: number
  // The most shots in flight at once
  pool: number
  // The most shots that leave the mass in one tick
  volley: number
  // How many of the units that stand nearest the strip's far end the shots leave from
  front: number
  // How near a shot must pass to a body to hit it
  reach: number
}

// Where a shot keeps its own two numbers: the place it was fired from, and how far it flies
const born = 0
const flies = 1

// What a strength may fall short of nothing and still count as spent
const slack = 1e-6

// What the verb keeps of a world from one tick to the next: the strength the mass has still to fire, short of a
// whole shot's, and which unit fired last. They are kept in an array, since a number with a fraction that is
// written to a field is made anew on the heap at every write
const kept = new WeakMap<World, Float64Array>()
const owed = 0
const last = 1

// Fire: every tick the mass shoots towards the strip's far end, whichever way it is heading, so a mass that has
// turned fires behind it, at what follows. What it fires in a second grows with its count, and leaves it as a
// few shots a tick from a capped pool, so each shot carries more as the mass grows. A shot is spent on the first
// thing it meets: a body takes what it carried, up to the body's own strength, and a blocker up to its own
// count. A shot reaches a blocker from its near side alone. On contact the mass trades one for one
export const fire: Verb<FireSpec, FireNumbers> = {
  built: true,
  tuning: { rate: 0.5, speed: 36, range: 30, pool: 180, volley: 3, front: 48, reach: 0.35 },
  validate: (spec) => (spec.arc === undefined || spec.arc.range > 0 ? [] : [`The arc's range, ${spec.arc.range}, is not above 0.`]),
  begin: (world) => void kept.set(world, new Float64Array(2)),
  act(world, spec, numbers, context) {
    const shots = world.shots
    const units = world.units
    const play = context.level.play
    const list = play.blockers
    const range = (spec.arc?.range ?? numbers.range) * context.tuning.phases.verb.reach

    // The shots in flight: each flies on until a blocker in its way stops it, it comes to the end of its arc or
    // of the strip, or it passes a body, which it hits. The bodies' grid is as their own phase last laid it
    if (shots.count > 0) {
      const bodies = world.bodies
      const grid = bodies.count > 0 ? gridOf(bodies, play.strip) : null
      const flown = numbers.speed * context.dt
      for (let row = shots.count - 1; row >= 0; row--) {
        const from = shots.s[row]
        const to = from + flown
        const x = shots.x[row]
        let stopped = false
        if (list) {
          for (let place = 0; place < list.length; place++) {
            const blocker = world.blockers[place]
            if (blocker.broken || blocker.count <= 0 || from >= blocker.s || to < blocker.s || Math.abs(x - blocker.x) > blocker.width / 2) continue
            const dealt = Math.min(shots.strength[row], blocker.count)
            blocker.count = blocker.count - dealt > slack ? blocker.count - dealt : 0
            blocker.state[3] = world.tick
            context.cues.cue('hit', blocker.s, x, dealt)
            stopped = true
            break
          }
        }
        if (stopped || to - shots.state[row * 4 + born] >= shots.state[row * 4 + flies] || to > play.strip.length) {
          remove(shots, row)
          continue
        }
        shots.s[row] = to
        if (!grid) continue
        // A row the grid gives may have left the crowd since the grid was laid
        const hit = grid.nearest(to, x, numbers.reach)
        if (hit < 0 || hit >= bodies.count) continue
        hurt(world, context, hit, shots.strength[row])
        remove(shots, row)
      }
    }

    if (world.count <= 0 || units.count === 0) return
    const held = kept.get(world)
    if (!held) throw new Error('The mass was asked to fire in a world whose run never began the verb.')

    // The shots leave from the units that stand nearest the strip's far end: the first rows of a mass heading
    // there, and the last of one that has turned
    const front = Math.min(units.count, Math.max(1, Math.floor(numbers.front)))
    const first = world.heading === 1 ? 0 : units.count - front
    let face = -Infinity
    for (let row = first; row < first + front; row++) if (units.s[row] > face) face = units.s[row]

    // Each blocker the shots could reach from where the mass stands, whichever lane it is in
    if (list) {
      for (let place = 0; place < list.length; place++) {
        const blocker = world.blockers[place]
        if (!blocker.broken && blocker.s > world.centre.s && blocker.s <= face + range) reaches(world, place)
      }
    }

    // What is owed is fired as whole strengths, shared among the tick's shots. While the pool is full it is
    // kept, up to a second's worth, and the shots that follow carry it
    const perSecond = world.count * numbers.rate
    held[owed] = Math.min(held[owed] + perSecond * context.dt, perSecond + 1)
    const whole = Math.floor(held[owed] + slack)
    const volley = Math.min(Math.floor(numbers.volley), whole, Math.min(numbers.pool, shots.capacity) - shots.count)
    if (volley <= 0) return
    const each = Math.floor(whole / volley)
    const extra = whole - each * volley
    // A stride that shares the shots out evenly across the front, coming to each of its units in turn: seven, or
    // one where seven divides the front, since seven would then come back to the same few
    const stride = front % 7 === 0 ? 1 : 7
    for (let shot = 0; shot < volley; shot++) {
      held[last] = (held[last] + stride) % front
      const unit = first + held[last]
      const strength = each + (shot < extra ? 1 : 0)
      const row = spawn(shots, units.s[unit], units.x[unit], strength)
      if (row < 0) return
      shots.state[row * 4 + born] = units.s[unit]
      shots.state[row * 4 + flies] = range
      context.cues.cue('shot', units.s[unit], units.x[unit], strength)
    }
    held[owed] -= whole
  },
  touch: (world, _unit, body, context) => trade(world, body, context),
  meet: spend,
  weigh(world, _spec, target) {
    if (target.body !== undefined) return -Math.min(world.count, world.bodies.strength[target.body])
    if (target.blocker !== undefined) return -Math.min(world.count, world.blockers[target.blocker].count)
    return 0
  },
}
