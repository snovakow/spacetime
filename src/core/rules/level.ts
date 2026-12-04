import type { DeepPartial, SpecOf, Stub, WaysOf } from './kind.ts'
import { kinds as registered } from './registry.ts'
import type { Kinds } from './registry.ts'
import type { Strip } from './strip.ts'
import { holds, stripFaults } from './strip.ts'
import type { Tuning } from './tuning.ts'
import type { Window } from './window.ts'
import { windowFaults } from './window.ts'

// A level is data. Its kinds are named by id from the registry's tables, so a level that names a kind no table
// holds fails typecheck, and one that names a kind not built yet fails validation

// What a level may name of each family: any of its ids, with that kind's own data beside it. As written here it
// is the loosest there is, any id and any data, which is how the rules read a level: validation, the world, the
// step, the run and the shared checks. So a test can hand them tables and levels of its own, and stays true
// however the registry's kinds are built. Every type below takes the registry's unless it is given others: Level
// is what a game writes, and Level<Specs> a level over any tables
export interface Specs {
  readonly formation: { readonly kind: string }
  readonly verb: { readonly kind: string }
  readonly prey: { readonly kind: string }
  readonly gate: { readonly kind: string }
  // A gate's ways are several at once, each under its own id
  readonly ways: Readonly<Record<string, unknown>>
  readonly behaviour: { readonly kind: string }
  readonly element: { readonly kind: string }
  readonly setPiece: { readonly kind: string }
}

// What a level may name of the tables given
export type SpecsOf<Tables extends Kinds> = {
  readonly formation: SpecOf<Tables['formations']>
  readonly verb: SpecOf<Tables['verbs']>
  readonly prey: SpecOf<Tables['prey']>
  readonly gate: SpecOf<Tables['gates']>
  readonly ways: WaysOf<Tables['gateWays']>
  readonly behaviour: SpecOf<Tables['behaviours']>
  readonly element: SpecOf<Tables['elements']>
  readonly setPiece: SpecOf<Tables['setPieces']>
}

type Registered = SpecsOf<typeof registered>

// Where a level stands on its game's axes, by their ids. The rules never read it
export type Place = Readonly<Record<string, number>>

export interface Level<N extends Specs = Registered> {
  // Its folder's name
  readonly id: string
  readonly name: string
  readonly place?: Place
  // Where each of its coordinates comes from
  readonly sources?: Readonly<Record<string, string>>
  // Its card's one line
  readonly line?: string
  // The key of its look among its game's loaders. A level with none is drawn plain
  readonly look?: string
  // What is played. A level with none is not built yet: it is drawn on its map, named and locked
  readonly play?: Play<N>
}

export interface Play<N extends Specs = Registered> {
  // How far the mass advances in one of the world's seconds
  readonly speed: number
  readonly strip: Strip
  // A run back: the mass turns, and finishes on its way back
  readonly turn?: Turn
  // A stand: the mass advances as in any level, but a boss in play halts it, a body that gets past it costs its
  // strength, and the drawing carries the scene with the mass. Never with a turn
  readonly stand?: true
  // The counts at which the second star and the third, critical mass, are won. Finishing wins the first
  readonly stars: readonly [second: number, critical: number]
  // Rows unless one is named
  readonly formation?: N['formation']
  readonly verb?: N['verb']
  readonly prey?: N['prey']
  readonly gates: readonly Gate<N>[]
  readonly pickups?: readonly PickupStream[]
  // The level's own names for the bodies it places, each a behaviour and a strength
  readonly cast?: Readonly<Record<string, Cast<N>>>
  readonly bodies?: readonly BodyGroup[]
  readonly blockers?: readonly Blocker[]
  readonly hazards?: readonly Hazard<N>[]
  readonly setPieces?: readonly SetPiece<N>[]
  // Met in the order they stand
  readonly bosses?: readonly Boss<N>[]
  // The level's own numbers, laid over the game's and the core's, the crowds' capacities among them
  readonly tuning?: DeepPartial<Tuning>
}

export type Gate<N extends Specs = Registered> = N['gate'] & {
  readonly s: number
  readonly x: number
  readonly width: number
  readonly ways?: N['ways']
}

// A line of pickups along the strip, one at every so many of its units
export interface PickupStream {
  readonly s: readonly [from: number, to: number]
  readonly x: number
  readonly every: number
  readonly value: number
  // Which of the mass's tallies of what it has gathered a pickup counts in: the first unless given
  readonly type?: number
}

export type Cast<N extends Specs = Registered> = N['behaviour'] & { readonly strength: number }

// Bodies of one of the cast: where they stand and how many
export interface BodyGroup {
  readonly cast: string
  readonly s: number
  readonly x: number
  readonly width: number
  readonly count: number
  // Its strength rides over it as a number
  readonly counted?: true
  // It stands until a blocker or a turn frees it
  readonly held?: true
}

// Something in the way that takes a count to break, and may free other things when it breaks
export interface Blocker {
  readonly count: number
  readonly s: number
  readonly x: number
  readonly width: number
  // The level's own name for how it is drawn
  readonly skin?: string
  readonly frees?: Frees
  // It rides ahead of the mass: s is its distance ahead of the mass's centre, kept every tick, even past the
  // strip's end. Shots stop at it, and bodies and the mass pass it. Never in a level that turns
  readonly rides?: true
  // It is tied again at its full count once every set piece it frees has acted and stands armed again. Such a
  // blocker frees set pieces alone
  readonly again?: true
}

// Any hazard may keep to a window of time
export type Hazard<N extends Specs = Registered> = N['element'] & { readonly open?: Window }

// The id is the level's own name for the piece, which its look answers
export type SetPiece<N extends Specs = Registered> = N['setPiece'] & { readonly id: string }

export interface Boss<N extends Specs = Registered> {
  readonly s: number
  readonly x: number
  readonly health: number
  // What touching it costs
  readonly toll: number
  readonly attacks: readonly Hazard<N>[]
}

// The mass stops at s = at, turns, and finishes at s = to on its way back, so its course is 2 at - to long. No
// gate or stream of pickups stands past at
export interface Turn {
  readonly at: number
  readonly to: number
  // What the turn wakes
  readonly frees?: Frees
}

// Places in the level's own lists. One type for what a broken blocker frees and what a turn wakes
export interface Frees {
  readonly gates?: readonly number[]
  readonly walls?: readonly number[]
  readonly setPieces?: readonly number[]
  readonly bodies?: readonly number[]
}

export type BuiltLevel<N extends Specs = Registered> = Level<N> & { readonly play: Play<N> }

// A level's file exports what this returns. It is declared twice, so that a key the type does not hold is
// refused and a built level stays known as built
export function defineLevel(level: BuiltLevel): BuiltLevel
export function defineLevel(level: Level): Level
export function defineLevel(level: Level): Level {
  return level
}

export function isBuilt<N extends Specs>(level: Level<N>): level is BuiltLevel<N> {
  return level.play !== undefined
}

// The kind a table holds under an id, where it is built; where it is not, the fault is noted
function named<Kind extends { readonly built: true }>(
  table: Readonly<Record<string, Kind | Stub>>,
  id: string,
  holder: string,
  faults: string[],
): Kind | null {
  if (!Object.hasOwn(table, id)) {
    faults.push(`${holder} names '${id}', which no table holds.`)
    return null
  }
  const kind = table[id]
  if (!kind.built) {
    faults.push(`${holder} names '${id}', which is not built yet.`)
    return null
  }
  return kind
}

const freed = [
  ['gates', 'gate'],
  ['walls', 'wall'],
  ['setPieces', 'set piece'],
  ['bodies', 'group of bodies'],
] as const

function freesFaults(frees: Frees | undefined, holder: string, play: Play<Specs>, faults: string[]): void {
  if (!frees) return
  const held = { gates: play.gates.length, walls: play.strip.walls.length, setPieces: play.setPieces?.length ?? 0, bodies: play.bodies?.length ?? 0 }
  for (const [list, word] of freed) {
    for (const place of frees[list] ?? []) {
      if (!Number.isInteger(place) || place < 0 || place >= held[list]) faults.push(`${holder} frees ${word} ${place}, which the level does not hold.`)
      else if (list === 'bodies' && !play.bodies?.[place].held) faults.push(`${holder} frees group of bodies ${place}, which is not held.`)
    }
  }
}

function hazardFaults(hazard: Hazard<Specs>, holder: string, level: Level<Specs>, kinds: Kinds, faults: string[]): void {
  const kind = named(kinds.elements, hazard.kind, holder, faults)
  if (kind?.validate) faults.push(...kind.validate(hazard, level, kinds))
  if (hazard.open) faults.push(...windowFaults(hazard.open, holder))
}

// Every fault in a level, in words, against the registry's tables unless others are handed. A level that names
// a kind not built yet has a fault, and a level with nothing to play has none to find
export function validateLevel(level: Level<Specs>, kinds: Kinds = registered): readonly string[] {
  const faults: string[] = []
  if (level.id === '') faults.push('The level has no id.')
  if (level.name === '') faults.push('The level has no name.')
  const play = level.play
  if (!play) return faults

  const { strip, turn } = play
  if (!(play.speed > 0)) faults.push(`The level's speed, ${play.speed}, is not above 0.`)
  faults.push(...stripFaults(strip))
  const [second, critical] = play.stars
  if (!(second >= 1 && critical >= second)) faults.push(`The stars' counts, ${second} and ${critical}, do not climb from 1 or more.`)

  // The course: a run, a run back or a stand
  if (turn) {
    if (play.stand) faults.push('The level is a stand and has a turn.')
    if (!(turn.at > 0 && turn.at <= strip.length)) faults.push(`The turn, at ${turn.at}, is not on the strip.`)
    if (!(turn.to >= 0)) faults.push(`The finish, at ${turn.to}, is before the strip's start.`)
    else if (!(turn.to < turn.at)) faults.push(`The finish, at ${turn.to}, is not short of the turn at ${turn.at}.`)
    freesFaults(turn.frees, 'The turn', play, faults)
  }

  if (play.formation) {
    const kind = named(kinds.formations, play.formation.kind, 'The formation', faults)
    if (kind?.validate) faults.push(...kind.validate(play.formation, level, kinds))
  }
  if (play.verb) {
    const kind = named(kinds.verbs, play.verb.kind, 'The verb', faults)
    if (kind?.validate) faults.push(...kind.validate(play.verb, level, kinds))
  }
  if (play.prey) {
    const kind = named(kinds.prey, play.prey.kind, 'The prey rule', faults)
    if (kind?.validate) faults.push(...kind.validate(play.prey, level, kinds))
  }

  play.gates.forEach((gate, place) => {
    const holder = `Gate ${place}`
    const kind = named(kinds.gates, gate.kind, holder, faults)
    if (kind?.validate) faults.push(...kind.validate(gate, level, kinds))
    if (!(gate.width > 0)) faults.push(`${holder} has no width.`)
    else if (!holds(strip, gate.s, gate.x, gate.width)) faults.push(`${holder} stands off the strip.`)
    if (turn && gate.s > turn.at) faults.push(`${holder} stands past the turn.`)
    for (const [id, spec] of Object.entries(gate.ways ?? {})) {
      if (spec === undefined) continue
      const way = named(kinds.gateWays, id, holder, faults)
      if (way?.validate) faults.push(...way.validate(spec, place, level, kinds))
    }
  })

  play.pickups?.forEach((stream, place) => {
    const holder = `Stream of pickups ${place}`
    const [from, to] = stream.s
    if (!(to >= from)) faults.push(`${holder} ends at ${to}, before it starts.`)
    else if (!holds(strip, from, stream.x) || !holds(strip, to, stream.x)) faults.push(`${holder} runs off the strip.`)
    if (turn && to > turn.at) faults.push(`${holder} runs past the turn.`)
    if (!(stream.every > 0)) faults.push(`${holder} has no spacing.`)
    if (!(stream.value > 0)) faults.push(`${holder} gives nothing.`)
    if (stream.type !== undefined && !(Number.isInteger(stream.type) && stream.type >= 0)) faults.push(`${holder} counts in tally ${stream.type}, which is no whole number from 0.`)
  })

  for (const [name, cast] of Object.entries(play.cast ?? {})) {
    const holder = `The cast's '${name}'`
    const kind = named(kinds.behaviours, cast.kind, holder, faults)
    if (kind?.validate) faults.push(...kind.validate(cast, level, kinds))
    if (!(cast.strength > 0)) faults.push(`${holder} has no strength.`)
  }

  play.bodies?.forEach((group, place) => {
    const holder = `Group of bodies ${place}`
    if (!Object.hasOwn(play.cast ?? {}, group.cast)) faults.push(`${holder} names '${group.cast}', which is not in the cast.`)
    if (!(Number.isInteger(group.count) && group.count >= 1)) faults.push(`${holder} holds ${group.count} bodies, which is no whole number from 1.`)
    if (!(group.width > 0)) faults.push(`${holder} has no width.`)
    else if (!holds(strip, group.s, group.x, group.width)) faults.push(`${holder} stands off the strip.`)
  })

  play.blockers?.forEach((blocker, place) => {
    const holder = `Blocker ${place}`
    if (!(blocker.count > 0)) faults.push(`${holder} takes no count to break.`)
    if (!(blocker.width > 0)) faults.push(`${holder} has no width.`)
    else if (blocker.rides ? !(blocker.s > 0 && holds(strip, 0, blocker.x, blocker.width)) : !holds(strip, blocker.s, blocker.x, blocker.width)) {
      faults.push(blocker.rides ? `${holder} does not ride ahead of the mass, on the strip.` : `${holder} stands off the strip.`)
    }
    if (blocker.rides && turn) faults.push(`${holder} rides, in a level that turns.`)
    if (blocker.again) {
      const frees = blocker.frees
      if (frees?.gates?.length || frees?.walls?.length || frees?.bodies?.length) faults.push(`${holder} is tied again, and frees more than set pieces.`)
      if (!frees?.setPieces?.length) faults.push(`${holder} is tied again, and frees no set piece to wait for.`)
    }
    freesFaults(blocker.frees, holder, play, faults)
  })

  play.hazards?.forEach((hazard, place) => hazardFaults(hazard, `Hazard ${place}`, level, kinds, faults))

  const pieces = new Set<string>()
  play.setPieces?.forEach((piece, place) => {
    const holder = `Set piece ${place}`
    const kind = named(kinds.setPieces, piece.kind, holder, faults)
    if (kind?.validate) faults.push(...kind.validate(piece, place, level, kinds))
    if (piece.id === '') faults.push(`${holder} has no id.`)
    else if (pieces.has(piece.id)) faults.push(`${holder} shares its id, '${piece.id}', with another.`)
    pieces.add(piece.id)
  })

  play.bosses?.forEach((boss, place) => {
    const holder = `Boss ${place}`
    if (!holds(strip, boss.s, boss.x)) faults.push(`${holder} stands off the strip.`)
    if (!(boss.health > 0)) faults.push(`${holder} has no health.`)
    if (!(boss.toll >= 0)) faults.push(`${holder} has a toll below 0.`)
    boss.attacks.forEach((attack, at) => hazardFaults(attack, `${holder}'s attack ${at}`, level, kinds, faults))
  })

  return faults
}
