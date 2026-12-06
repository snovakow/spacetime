import type { Naming } from './kind.ts'
import type { BuiltLevel, Hazard, Play, Specs } from './level.ts'
import type { Tuning } from './tuning.ts'
import { isOpen } from './window.ts'

// The world is everything a level holds while it is played: four crowds as typed arrays, lists for the few
// things, and a handful of numbers. Only a step writes it

// How many rows each crowd is made to hold: the mass draws at most about this many units, and past it the count
// climbs by rank; a horde is held whole, so that one seed gives one result wherever it is played. A game or a
// level may lay its own over these
export const capacity = { units: 1500, bodies: 6000, shots: 1500, pickups: 1500 }

// The tick of something that has not happened in this run: far enough back that nothing drawn by the time since
// it still shows
export const longAgo = -1e6

// A body that came from no entry of the level's bodies
export const noGroup = 0xffff

// The turn that spreads the phases of rows spawned one after another most evenly
const golden = 0.6180339887498949

// Many things of one sort, a row each. A row's place in the arrays changes when another is removed
export interface Crowd {
  readonly capacity: number
  count: number
  // How many rows it has ever spawned, which spreads their phases
  spawned: number
  readonly s: Float32Array
  readonly x: Float32Array
  // Where each row stood a tick ago, which the drawing mixes with where it stands
  readonly lastS: Float32Array
  readonly lastX: Float32Array
  // Each row's own phase of motion, 0 to 1, which the drawing moves it by: given when it is spawned and kept
  // while it lives, so that a row moved into another's place moves on in step
  readonly phase: Float32Array
  readonly strength: Float32Array
  readonly type: Uint8Array
  // For a body, the entry of the level's bodies it came from, which its young keep
  readonly group: Uint16Array
  // Four numbers a row: the first two are its own kind's, a body's behaviour's or a shot's verb's; the third is
  // a mark, set by prey rules and elements; the fourth is the tick it was last hit
  readonly state: Float32Array
}

// The same four numbers for every thing in a list
export interface Listed {
  readonly state: Float32Array
}

export interface WallState extends Listed {
  open: boolean
  // The tick it last opened or shut
  since: number
}

export interface GateState extends Listed {
  readonly label: string
  taken: boolean
  // Shut away until a blocker's breaking or a turn frees it
  sealed: boolean
  s: number
  x: number
}

export interface BlockerState extends Listed {
  count: number
  // Written each tick for a blocker that rides
  s: number
  readonly x: number
  readonly width: number
  broken: boolean
  // The tick it last broke or was tied again
  since: number
}

export interface HazardState extends Listed {
  s: number
  x: number
  // Its footprint's size, written by its kind: a ring's radius is half its width
  width: number
  length: number
  stage: 'waiting' | 'warning' | 'striking' | 'done'
  // The tick its stage last changed
  since: number
}

export interface SetPieceState extends Listed {
  // A piece that falls goes armed, acting, done; one that guards goes armed, acting and armed again
  stage: 'armed' | 'acting' | 'done'
  // The tick its stage last changed
  since: number
  // What is left of its act, 1 down to 0, written by its kind from the world's seconds, so the pace scales it
  left: number
  // Where it stands, kept by its kind
  s: number
  x: number
}

export interface BossState extends Listed {
  // Its place among the level's bosses
  readonly index: number
  health: number
  s: number
  x: number
  // The place in the world's hazards of the attack under way, or -1
  attack: number
  since: number
}

export interface World {
  // Fixed steps taken
  tick: number
  // The world's own seconds, which the pace scales
  time: number
  // The count is health, strength and score at once
  count: number
  pace: number
  paceRange: readonly [slowest: number, fastest: number] | null
  // A factor on the formation's spacing, 1 when neutral
  spread: number
  // The world's seconds of untouchability left
  shield: number
  // How far along the strip is seen, in its units: Infinity for no limit
  sight: number
  // A factor on the mass's advance, 1 when neutral
  flow: number
  // Whether any unit met a body on the last tick, which slows the next advance
  meeting: boolean
  // The way the mass travels along the strip: 1 towards its far end, until a run back turns it
  heading: 1 | -1
  // The tick it turned, -1 before
  turned: number
  // What the mass has picked up, a tally for each type of pickup
  readonly gathered: Float32Array
  readonly centre: { s: number; x: number; lastS: number; lastX: number }
  // Half the depth of the mass along the strip as the formation follows it, which is no faster than its own
  // rate: where that stood a tick ago, and where it stands now. A drawing mixes the two as it mixes a unit's
  // places, so what it stands off the mass by is the same at the same instant however its frames fell
  readonly depth: Float64Array
  readonly units: Crowd
  readonly bodies: Crowd
  readonly shots: Crowd
  readonly pickups: Crowd
  readonly walls: WallState[]
  readonly gates: GateState[]
  readonly blockers: BlockerState[]
  // The level's hazards, then each boss's attacks in the order the bosses stand
  readonly hazards: HazardState[]
  readonly setPieces: SetPieceState[]
  // Three numbers for each entry of the level's bodies: the strength still standing, and its centre's s and x
  readonly groups: Float32Array
  // The boss in play
  boss: BossState | null
}

export function createCrowd(room: number): Crowd {
  return {
    capacity: room,
    count: 0,
    spawned: 0,
    s: new Float32Array(room),
    x: new Float32Array(room),
    lastS: new Float32Array(room),
    lastX: new Float32Array(room),
    phase: new Float32Array(room),
    strength: new Float32Array(room),
    type: new Uint8Array(room),
    group: new Uint16Array(room).fill(noGroup),
    state: new Float32Array(room * 4),
  }
}

// Adds a row and gives its place, or -1 where the crowd is full. It stood a tick ago where it stands now, so it
// is drawn where it was gained
export function spawn(crowd: Crowd, s: number, x: number, strength = 1, type = 0, group = noGroup): number {
  const row = crowd.count
  if (row >= crowd.capacity) return -1
  crowd.s[row] = crowd.lastS[row] = s
  crowd.x[row] = crowd.lastX[row] = x
  crowd.phase[row] = (crowd.spawned * golden) % 1
  crowd.spawned += 1
  crowd.strength[row] = strength
  crowd.type[row] = type
  crowd.group[row] = group
  crowd.state.fill(0, row * 4, row * 4 + 3)
  crowd.state[row * 4 + 3] = longAgo
  crowd.count = row + 1
  return row
}

// Removes a row by moving the last row into its place, so the rows stay packed. A loop that removes as it goes
// runs from the last row down
export function remove(crowd: Crowd, row: number): void {
  const last = crowd.count - 1
  if (row !== last) {
    crowd.s[row] = crowd.s[last]
    crowd.x[row] = crowd.x[last]
    crowd.lastS[row] = crowd.lastS[last]
    crowd.lastX[row] = crowd.lastX[last]
    crowd.phase[row] = crowd.phase[last]
    crowd.strength[row] = crowd.strength[last]
    crowd.type[row] = crowd.type[last]
    crowd.group[row] = crowd.group[last]
    crowd.state.copyWithin(row * 4, last * 4, last * 4 + 4)
  }
  crowd.count = last
}

// The data of the hazard at a place in the world's hazards
export function hazardAt(play: Play<Specs>, place: number): Hazard<Specs> | undefined {
  const own = play.hazards?.length ?? 0
  if (place < own) return play.hazards?.[place]
  let before = own
  for (const boss of play.bosses ?? []) {
    if (place < before + boss.attacks.length) return boss.attacks[place - before]
    before += boss.attacks.length
  }
  return undefined
}

const listed = (): Float32Array => new Float32Array(4)

// A level's world as it starts: one unit at the strip's near end, every list laid from the level's data, and
// every number neutral. The crowds beside the units start empty, for the run to fill. The level is read over
// the tables the naming holds
export function createWorld(level: BuiltLevel<Specs>, tuning: Tuning, naming: Naming): World {
  const play = level.play
  const sealed = new Set<number>(play.turn?.frees?.gates)
  for (const blocker of play.blockers ?? []) for (const gate of blocker.frees?.gates ?? []) sealed.add(gate)
  let attacks = 0
  for (const boss of play.bosses ?? []) attacks += boss.attacks.length
  let tallies = 1
  for (const stream of play.pickups ?? []) tallies = Math.max(tallies, (stream.type ?? 0) + 1)

  const world: World = {
    tick: 0,
    time: 0,
    count: 1,
    pace: 1,
    paceRange: null,
    spread: 1,
    shield: 0,
    sight: Infinity,
    flow: 1,
    meeting: false,
    heading: 1,
    turned: -1,
    gathered: new Float32Array(tallies),
    centre: { s: 0, x: 0, lastS: 0, lastX: 0 },
    depth: new Float64Array(2),
    units: createCrowd(tuning.capacity.units),
    bodies: createCrowd(tuning.capacity.bodies),
    shots: createCrowd(tuning.capacity.shots),
    pickups: createCrowd(tuning.capacity.pickups),
    walls: play.strip.walls.map((wall) => ({ state: listed(), open: wall.open ? isOpen(wall.open, 0) : false, since: longAgo })),
    gates: play.gates.map((gate, place) => {
      const kind = Object.hasOwn(naming.kinds.gates, gate.kind) ? naming.kinds.gates[gate.kind] : undefined
      return { state: listed(), label: kind?.built ? kind.label(gate, naming) : '', taken: false, sealed: sealed.has(place), s: gate.s, x: gate.x }
    }),
    blockers: (play.blockers ?? []).map((blocker) => ({ state: listed(), count: blocker.count, s: blocker.s, x: blocker.x, width: blocker.width, broken: false, since: longAgo })),
    hazards: Array.from({ length: (play.hazards?.length ?? 0) + attacks }, () => ({ state: listed(), s: 0, x: 0, width: 0, length: 0, stage: 'waiting' as const, since: longAgo })),
    setPieces: (play.setPieces ?? []).map(() => ({ state: listed(), stage: 'armed' as const, since: longAgo, left: 1, s: 0, x: 0 })),
    groups: new Float32Array((play.bodies?.length ?? 0) * 3),
    boss: null,
  }
  spawn(world.units, 0, 0)
  return world
}
