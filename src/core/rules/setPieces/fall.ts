import { tickLength } from '../clock.ts'
import type { Level, Specs } from '../level.ts'
import { charge, settle } from '../phases/bodies.ts'
import { holds } from '../strip.ts'
import type { StepContext } from '../step.ts'
import type { World } from '../world.ts'
import { noGroup, remove } from '../world.ts'
import type { SetPieceKind } from './setPiece.ts'

interface FallSpec {
  // The patch of the strip it falls on: a stretch along the strip, and across it the strip's whole width unless
  // given
  readonly onto: { readonly s: readonly [from: number, to: number]; readonly x?: readonly [left: number, right: number] }
  // The world's seconds from its freeing to its impact, where the level sets them for itself
  readonly falls?: number
}

interface FallNumbers {
  falls: number
}

// Where a piece that falls keeps, among its own four numbers, the size of its patch, along the strip and across
// it, which its drawing reads, and the world's seconds at which it began to fall
const along = 0
const across = 1
const began = 2

// Those four numbers are kept to about seven figures, so the time read back from them may be a few millionths of
// a second off: the fall is taken as over within this, far under a tick
const near = 1e-4

// The patch as it stands across the strip: the level's own stretch, or the strip's whole width
function sides(spec: FallSpec, context: StepContext, out: { left: number; right: number }): void {
  const half = context.level.play.strip.width / 2
  out.left = spec.onto.x ? spec.onto.x[0] : -half
  out.right = spec.onto.x ? spec.onto.x[1] : half
}

const patch = { left: 0, right: 0 }

// The impact: everything that stands on the patch is gone. A body is taken away whole, and its group's tally
// with it; a unit costs the mass its strength. One cue says what fell on the bodies, and one loss what it took
// of the mass
function land(world: World, piece: number, context: StepContext): void {
  const state = world.setPieces[piece]
  const fromS = state.s - state.state[along] / 2
  const toS = state.s + state.state[along] / 2
  const left = state.x - state.state[across] / 2
  const right = state.x + state.state[across] / 2
  const bodies = world.bodies
  const groups = world.groups
  let crushed = 0
  for (let row = bodies.count - 1; row >= 0; row--) {
    const s = bodies.s[row]
    const x = bodies.x[row]
    if (s < fromS || s > toS || x < left || x > right) continue
    const group = bodies.group[row]
    if (group !== noGroup && group * 3 < groups.length) groups[group * 3] = Math.max(0, groups[group * 3] - bodies.strength[row])
    crushed += bodies.strength[row]
    remove(bodies, row)
  }
  const units = world.units
  let taken = 0
  for (let row = 0; row < units.count; row++) {
    const s = units.s[row]
    const x = units.x[row]
    if (s >= fromS && s <= toS && x >= left && x <= right) taken += units.strength[row]
  }
  if (taken > 0 && world.shield <= 0) charge(world, context, Math.min(world.count, taken), state.s, state.x)
  context.cues.cue('collapse', state.s, state.x, crushed)
  settle(world, context)
}

// A piece that falls, as a tree, a slab or an ice shelf does: armed, it stands; freed, it falls for its time in
// the world's seconds, writing what is left of the fall; and at its impact what stands on its patch is gone, and
// it is done. It stands on the middle of its patch
export const fall: SetPieceKind<FallSpec, FallNumbers> = {
  built: true,
  tuning: { falls: 1.5 },
  step(world, piece, spec, numbers, context) {
    const state = world.setPieces[piece]
    sides(spec, context, patch)
    state.s = (spec.onto.s[0] + spec.onto.s[1]) / 2
    state.x = (patch.left + patch.right) / 2
    state.state[along] = spec.onto.s[1] - spec.onto.s[0]
    state.state[across] = patch.right - patch.left
    if (state.stage !== 'acting') return
    // The tick it was freed in is the first of its fall
    if (state.since === world.tick) state.state[began] = world.time
    const falls = spec.falls ?? numbers.falls
    const fallen = world.time + context.dt - state.state[began]
    if (fallen < falls - near) {
      state.left = 1 - fallen / falls
      return
    }
    state.left = 0
    land(world, piece, context)
    state.stage = 'done'
    state.since = world.tick
  },
  // What felling it now would give: the strength of the bodies that stand on its patch, less that of the mass's
  // own units that stand there. Once it has fallen it gives nothing
  weigh(world, piece) {
    const state = world.setPieces[piece]
    if (state.stage === 'done') return 0
    const fromS = state.s - state.state[along] / 2
    const toS = state.s + state.state[along] / 2
    const left = state.x - state.state[across] / 2
    const right = state.x + state.state[across] / 2
    let worth = 0
    const bodies = world.bodies
    for (let row = 0; row < bodies.count; row++) {
      const s = bodies.s[row]
      const x = bodies.x[row]
      if (s >= fromS && s <= toS && x >= left && x <= right) worth += bodies.strength[row]
    }
    const units = world.units
    for (let row = 0; row < units.count; row++) {
      const s = units.s[row]
      const x = units.x[row]
      if (s >= fromS && s <= toS && x >= left && x <= right) worth -= units.strength[row]
    }
    return worth
  },
  validate(spec, piece, level: Level<Specs>) {
    const faults: string[] = []
    const holder = `Set piece ${piece}`
    const play = level.play
    if (!play) return faults
    const [from, to] = spec.onto.s
    if (!(to > from)) faults.push(`${holder} falls onto a stretch that ends at ${to}, no further than it starts.`)
    else if (!holds(play.strip, from, 0) || !holds(play.strip, to, 0)) faults.push(`${holder} falls onto a stretch off the strip.`)
    if (spec.onto.x) {
      const [left, right] = spec.onto.x
      const half = play.strip.width / 2
      if (!(right > left) || left < -half || right > half) faults.push(`${holder} falls across the strip from ${left} to ${right}, which is not a stretch of it.`)
    }
    if (spec.falls !== undefined && !(spec.falls >= tickLength)) faults.push(`${holder} falls in ${spec.falls} seconds, under a tick.`)
    // A piece nothing frees never falls
    const freed = play.turn?.frees?.setPieces?.includes(piece) || (play.blockers ?? []).some((blocker) => blocker.frees?.setPieces?.includes(piece))
    if (!freed) faults.push(`${holder} falls, and nothing frees it.`)
    return faults
  },
}
