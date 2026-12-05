import type { Behaviour } from '../behaviours/behaviour.ts'
import { gridOf } from '../grid.ts'
import { numbersFor } from '../kind.ts'
import type { Phase, StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { noGroup, remove } from '../world.ts'
import { muster } from './form.ts'

// The bodies are the opposition: each has a place, a strength and the behaviour its cast names. This phase moves
// them, packs them and keeps them off the walls, and keeps the tally of each of the level's groups. What hurts a
// body and what a body costs the mass are here too, since a verb, a touch, a blocker and a body that gets past
// a stand all come to one of the two

interface BodiesNumbers {
  // How near two bodies may stand. Nearer, each is pushed off the other
  spacing: number
  // The share of an overlap that one tick's push makes good
  push: number
  // How far a body keeps from a wall and from the strip's edge: half its own width
  margin: number
  // In a stand, what a body that gets past the mass costs: this many times its strength
  leak: number
  // How far behind the mass's rearmost unit a body in a stand is gone, and how far past the strip's near end a
  // body anywhere is
  line: number
}

// One of the level's cast as the phase calls it: its data, its behaviour where that is built, and the
// behaviour's own numbers
interface Member {
  readonly spec: { readonly kind: string }
  readonly kind: Behaviour<unknown, object> | null
  readonly numbers: object
}

// What the phase keeps of a world from one tick to the next, which the world has no place for
interface Kept {
  // Whether each of the level's groups of bodies is free to move. One that is held stands until it is freed
  readonly free: Uint8Array
  // The level's cast, in the order a body's type counts them
  readonly cast: readonly Member[]
  // The sums a tally is made from, four for each group: its strength, its bodies, and their places along and
  // across the strip
  readonly sums: Float64Array
  // What the mass owes that is still short of one of its count. It is kept in an array of one, since a number
  // with a fraction that is written to a field is made anew on the heap at every write
  readonly owed: Float64Array
}

const kept = new WeakMap<World, Kept>()

// Makes what a world keeps, from the level's groups and cast
function keep(world: World, context: StepContext): Kept {
  const play = context.level.play
  const groups = play.bodies ?? []
  const table = context.kinds.behaviours
  const held: Kept = {
    free: Uint8Array.from(groups, (group) => (group.held ? 0 : 1)),
    cast: Object.values(play.cast ?? {}).map((spec) => {
      const kind = Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
      return { spec, kind: kind?.built ? kind : null, numbers: numbersFor(context.tuning, 'behaviours', spec.kind) }
    }),
    sums: new Float64Array(groups.length * 4),
    owed: new Float64Array(1),
  }
  kept.set(world, held)
  return held
}

// What a world keeps, made the first time it is asked for: on the first tick, and never after it. The making is
// a function of its own, since a function that holds a closure over what it was handed makes a scope on the heap
// each time it is called, whether or not the closure is ever made, and this one is called every tick
function keptFor(world: World, context: StepContext): Kept {
  return kept.get(world) ?? keep(world, context)
}

// Frees one of the level's groups of bodies that was held, which then takes up its cast's own behaviour
export function wake(world: World, context: StepContext, group: number): void {
  const free = keptFor(world, context).free
  if (group >= 0 && group < free.length) free[group] = 1
}

// Whether one of the level's groups of bodies still stands held
export function isHeld(world: World, context: StepContext, group: number): boolean {
  const free = keptFor(world, context).free
  return group >= 0 && group < free.length && free[group] === 0
}

// What a strength may fall short of nothing and still count as gone, and what a sum of costs may fall short of
// the whole number it stands for
const slack = 1e-6

// Takes strength from a body, and gives how much was taken: no more than it had. A body with none left is gone.
// Each blow queues one cue that carries what it took, hit where the body stands on and kill where it does not,
// so the cues add up to the strength removed. Since a body that is gone leaves its row to the last, a loop that
// hurts as it goes runs from the last row down, or takes each row it is given as it finds it
export function hurt(world: World, context: StepContext, body: number, damage: number): number {
  const bodies = world.bodies
  const had = bodies.strength[body]
  const dealt = Math.min(damage, had)
  if (!(dealt > 0)) return 0
  const s = bodies.s[body]
  const x = bodies.x[body]
  const group = bodies.group[body]
  if (group !== noGroup && group * 3 < world.groups.length) world.groups[group * 3] = Math.max(0, world.groups[group * 3] - dealt)
  if (had - dealt > slack) {
    bodies.strength[body] = had - dealt
    bodies.state[body * 4 + 3] = world.tick
    context.cues.cue('hit', s, x, dealt)
  } else {
    remove(bodies, body)
    context.cues.cue('kill', s, x, dealt)
  }
  return dealt
}

// The loss a phase has charged the mass in the tick in hand, and where the last of it fell. A phase charges as
// it goes and settles once, so that a tick in which a horde's front meets the mass queues one loss and not a
// hundred
const charged = { amount: 0, s: 0, x: 0 }

// Charges the mass some of its count, at a place. The count is whole, so what is owed short of one is kept and
// charged with the next
export function charge(world: World, context: StepContext, amount: number, s: number, x: number): void {
  if (!(amount > 0) || world.count <= 0) return
  const owed = keptFor(world, context).owed
  owed[0] += amount
  const whole = Math.min(world.count, Math.floor(owed[0] + slack))
  if (whole <= 0) return
  owed[0] = Math.max(0, owed[0] - whole)
  world.count -= whole
  charged.amount += whole
  charged.s = s
  charged.x = x
}

// Settles what a phase has charged: one loss for the tick, with what it took, and the units follow the count
export function settle(world: World, context: StepContext): void {
  if (charged.amount <= 0) return
  context.cues.cue('loss', charged.s, charged.x, charged.amount)
  charged.amount = 0
  muster(world, context, world.centre.s, world.centre.x, 0)
}

// The rows a push asks the grid for at once: more than stand within the spacing of any one place
const near = new Int32Array(48)

// Moves each body by its behaviour, packs them by a push that keeps any two the spacing apart, and keeps them
// on their own side of every shut wall, so a horde flows round a wall and never through it. A group that is
// held stands as it was laid until it is freed. A body that walks off the strip's near end is gone; in a stand,
// one that gets past the mass is gone and costs the mass its strength. The work for each body is a look into a
// few cells of the grid, however many bodies there are
export const bodies: Phase<BodiesNumbers> = {
  tuning: { spacing: 0.42, push: 0.5, margin: 0.2, leak: 1, line: 3 },
  run(world, context) {
    const crowd = world.bodies
    const groups = world.groups
    if (crowd.count === 0) {
      // With none left, each group's strength is none, and its place stays the last it had
      for (let group = 0; group * 3 < groups.length; group++) groups[group * 3] = 0
      return
    }
    const play = context.level.play
    const numbers = context.tuning.phases.bodies
    const held = keptFor(world, context)
    const { free, cast, sums } = held

    // Where a body is gone: behind the rearmost unit of a stand, or off the strip's near end
    let gone = -numbers.line
    if (play.stand) {
      const units = world.units
      let rear = world.centre.s
      for (let row = 0; row < units.count; row++) if (units.s[row] < rear) rear = units.s[row]
      gone = rear - numbers.line
    }

    // Each body that is free moves as its cast's behaviour says
    let moving = 0
    for (let row = crowd.count - 1; row >= 0; row--) {
      const group = crowd.group[row]
      if (group !== noGroup && group < free.length && free[group] === 0) continue
      const member = crowd.type[row] < cast.length ? cast[crowd.type[row]] : undefined
      if (member?.kind) member.kind.move(world, row, member.spec, member.numbers, context)
      moving += 1
      if (crowd.s[row] < gone) {
        if (play.stand) charge(world, context, numbers.leak * crowd.strength[row], crowd.s[row], crowd.x[row])
        remove(crowd, row)
      }
    }
    settle(world, context)

    // The grid is laid once a tick, here, for the push and for whatever asks after the bodies until the next
    const strip = play.strip
    const grid = gridOf(crowd, strip)
    grid.fill(crowd)

    if (moving > 0) {
      const spacing = numbers.spacing
      const walls = strip.walls
      const edge = strip.width / 2 - numbers.margin
      for (let row = 0; row < crowd.count; row++) {
        const group = crowd.group[row]
        if (group !== noGroup && group < free.length && free[group] === 0) continue
        let s = crowd.s[row]
        let x = crowd.x[row]

        // Pushed off each body that stands too near, by a share of how far the two overlap
        const found = grid.within(s, x, spacing, near)
        let alongPush = 0
        let acrossPush = 0
        for (let at = 0; at < found; at++) {
          const other = near[at]
          if (other === row || other >= crowd.count) continue
          let ds = s - crowd.s[other]
          let dx = x - crowd.x[other]
          let apart = Math.sqrt(ds * ds + dx * dx)
          if (apart >= spacing) continue
          // Two on one spot part across the strip, by their rows, so that the push has a way to go
          if (apart < slack) {
            ds = 0
            dx = row > other ? slack : -slack
            apart = slack
          }
          const share = ((spacing - apart) / apart) * numbers.push
          alongPush += ds * share
          acrossPush += dx * share
        }
        s += alongPush
        x += acrossPush

        // On its own side of each shut wall it stands beside, and on the strip
        for (let place = 0; place < walls.length; place++) {
          const wall = walls[place]
          if (world.walls[place].open || s < wall.s[0] || s > wall.s[1]) continue
          const wasRight = crowd.lastX[row] >= wall.x
          if (wasRight) x = Math.max(x, wall.x + numbers.margin)
          else x = Math.min(x, wall.x - numbers.margin)
        }
        crowd.s[row] = s
        crowd.x[row] = Math.max(-edge, Math.min(edge, x))
      }
    }

    // The tallies: each group's strength still standing, and the middle of where its bodies stand. A group with
    // none left keeps the place it last had
    sums.fill(0)
    for (let row = 0; row < crowd.count; row++) {
      const group = crowd.group[row]
      if (group === noGroup || group * 4 >= sums.length) continue
      sums[group * 4] += crowd.strength[row]
      sums[group * 4 + 1] += 1
      sums[group * 4 + 2] += crowd.s[row]
      sums[group * 4 + 3] += crowd.x[row]
    }
    for (let group = 0; group * 3 < groups.length; group++) {
      const standing = sums[group * 4 + 1]
      groups[group * 3] = sums[group * 4]
      if (standing > 0) {
        groups[group * 3 + 1] = sums[group * 4 + 2] / standing
        groups[group * 3 + 2] = sums[group * 4 + 3] / standing
      }
    }
  },
}
