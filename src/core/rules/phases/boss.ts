import type { Phase, StepContext } from '../step.ts'
import { isOpen } from '../window.ts'
import type { BossState, World } from '../world.ts'
import { longAgo, remove } from '../world.ts'
import { arrived } from './advance.ts'
import { charge, settle } from './bodies.ts'

interface BossNumbers {
  // How wide a boss stands, across the strip and along it: a shot that reaches its place within half of this
  // is spent on it, and a unit that comes within half of it touches it
  size: number
  // How far along the strip from a boss the mass's centre stands for the boss to attack it
  range: number
  // The world's seconds a boss rests between one attack's end and the next one's beginning
  rest: number
}

// Where a boss keeps, among its own four numbers, beside the latch the advance keeps in the first: the place
// among its attacks of the next one to begin, and the world's seconds at which its last attack ended
const next = 1
const rested = 2

// What a strength may fall short of nothing and still count as gone
const slack = 1e-6
// Its four numbers are kept to about seven figures, so a time read back from them may be a few millionths of a
// second off: a rest is taken as over within this, far under a tick
const near = 1e-4

// Each world's bosses, made as its run begins, so that bringing on the next makes nothing
const kept = new WeakMap<World, readonly BossState[]>()

// Where a boss's attack stands in the world's hazards: after the level's own, and after every attack of the
// bosses before it
function placeOf(context: StepContext, boss: number, attack: number): number {
  const play = context.level.play
  let place = play.hazards?.length ?? 0
  const bosses = play.bosses ?? []
  for (let before = 0; before < boss; before++) place += bosses[before].attacks.length
  return place + attack
}

// What the mass covers across the strip, kept here and written over for each scout, so that none is made in one
const spanned = { off: 0, width: 0 }

// A level's bosses, met in the order they stand: the first is in play from the start, and each after it once the
// one before has fallen. The boss in play takes the shots that reach its place, and a mass that touches it pays
// its toll a second, which the boss loses too; at nothing it falls. While the mass stands within range it
// attacks, one of its attacks after another with a rest between, each begun only while its window is open. It
// leaves the first of its four numbers alone, where the advance keeps whether a stand has halted for it
export const boss: Phase<BossNumbers> = {
  tuning: { size: 2.4, range: 60, rest: 2 },
  begin(world, context) {
    const bosses = context.level.play.bosses
    if (!bosses || bosses.length === 0) return
    const states = bosses.map((data, index): BossState => {
      const state = new Float32Array(4)
      state[rested] = longAgo
      return { state, index, health: data.health, s: data.s, x: data.x, attack: -1, since: longAgo }
    })
    kept.set(world, states)
    world.boss = states[0]
  },
  run(world, context) {
    const play = context.level.play
    const bosses = play.bosses
    const current = world.boss
    if (!bosses || bosses.length === 0 || !current) return
    const data = bosses[current.index]
    const numbers = context.tuning.phases.boss
    const half = numbers.size / 2

    // The shots that reached its place in this tick, within its width, are spent on it
    const shots = world.shots
    for (let row = shots.count - 1; row >= 0 && current.health > slack; row--) {
      if (!(shots.lastS[row] < current.s && shots.s[row] >= current.s) || Math.abs(shots.x[row] - current.x) > half) continue
      const dealt = Math.min(shots.strength[row], current.health)
      current.health -= dealt
      current.state[3] = world.tick
      context.cues.cue('hit', current.s, shots.x[row], dealt)
      remove(shots, row)
    }

    // A touch: the mass pays its toll a second while any unit stands within its size, and the boss loses as much
    if (data.toll > 0 && world.count > 0 && current.health > slack) {
      const units = world.units
      let touching = false
      for (let row = 0; row < units.count && !touching; row++) touching = Math.abs(units.s[row] - current.s) <= half && Math.abs(units.x[row] - current.x) <= half
      if (touching) {
        const paid = Math.min(world.count, data.toll * context.dt)
        charge(world, context, paid, current.s, current.x)
        current.health -= paid
        settle(world, context)
      }
    }

    // At nothing it falls, any attack it had under way with it, and the next boss comes on
    if (current.health <= slack) {
      current.health = 0
      if (current.attack >= 0) {
        const attack = world.hazards[current.attack]
        attack.stage = 'done'
        attack.since = world.tick
        current.attack = -1
      }
      context.cues.cue('kill', current.s, current.x, data.health)
      const states = kept.get(world)
      world.boss = states && current.index + 1 < states.length ? states[current.index + 1] : null
      return
    }

    // An attack under way ends once its hazard is done, or has struck and waits to come again
    if (current.attack >= 0) {
      const attack = world.hazards[current.attack]
      if (attack.stage === 'done' || (attack.stage === 'waiting' && attack.since !== longAgo && attack.since >= current.since)) {
        current.attack = -1
        current.since = world.tick
        current.state[rested] = world.time
      }
      return
    }

    // The next attack, where it has one, the mass stands within range and is still on its course, and the boss
    // has rested
    const attacks = data.attacks
    if (attacks.length === 0 || world.count <= 0 || arrived(world, play)) return
    if (Math.abs(world.centre.s - current.s) > numbers.range || world.time - current.state[rested] < numbers.rest - near) return
    // The next in turn whose window is open, passing over any whose window is shut
    let which = -1
    for (let tried = 0; tried < attacks.length && which < 0; tried++) {
      const one = (current.state[next] + tried) % attacks.length
      const span = attacks[one].open
      if (!span || isOpen(span, world.time)) which = one
    }
    if (which < 0) return
    const place = placeOf(context, current.index, which)
    const hazard = world.hazards[place]
    hazard.stage = 'waiting'
    hazard.since = longAgo
    current.attack = place
    current.since = world.tick
    current.state[next] = (which + 1) % attacks.length
  },
  // A boss ahead on the mass's way costs its toll for as long as the mass would stand at it
  scout(world, outlook, context) {
    const current = world.boss
    const bosses = context.level.play.bosses
    if (!current || !bosses || bosses.length === 0) return
    const toll = bosses[current.index].toll
    if (!(toll > 0)) return
    const units = world.units
    const centre = world.centre
    let low = centre.x
    let high = centre.x
    for (let row = 0; row < units.count; row++) {
      if (units.x[row] < low) low = units.x[row]
      if (units.x[row] > high) high = units.x[row]
    }
    spanned.off = (low + high) / 2 - centre.x
    spanned.width = high - low
    const size = context.tuning.phases.boss.size
    const play = context.level.play
    // The world's seconds the mass takes to pass it, which its toll is reckoned by
    const seconds = size / Math.max(1e-6, play.speed * world.flow)
    outlook.note(current.s, current.x - spanned.off, size + spanned.width, -toll * seconds)
  },
}
