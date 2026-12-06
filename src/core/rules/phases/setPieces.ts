import { numbersFor } from '../kind.ts'
import type { Play, SetPiece, Specs } from '../level.ts'
import type { SetPieceKind } from '../setPieces/setPiece.ts'
import type { Phase, StepContext } from '../step.ts'
import type { World } from '../world.ts'

// The set pieces a level places, each a kind of its own that the phase steps every tick, whatever its stage.
// The stages are the phase's: a piece stands armed until it is freed, by the breaking of a blocker that names it
// or by the turn that names it, and the phase then sets it acting, on that tick. What it does while it acts,
// and when it is done or armed again, is its kind's to say

// The kind a piece is, where it is built
function kindOf(piece: SetPiece<Specs>, context: StepContext): SetPieceKind<unknown, object> | null {
  const table = context.kinds.setPieces
  const kind = Object.hasOwn(table, piece.kind) ? table[piece.kind] : undefined
  return kind?.built ? kind : null
}

// Whether a piece is freed in the tick in hand: by a blocker that names it and broke in this tick, or by the
// turn, where the turn names it and fell in this tick
function freed(world: World, play: Play<Specs>, piece: number): boolean {
  if (world.turned === world.tick && play.turn?.frees?.setPieces?.includes(piece)) return true
  const blockers = play.blockers
  if (!blockers) return false
  for (let place = 0; place < blockers.length; place++) {
    const state = world.blockers[place]
    if (state.broken && state.since === world.tick && blockers[place].frees?.setPieces?.includes(piece)) return true
  }
  return false
}

export const setPieces: Phase = {
  tuning: {},
  // Each piece's kind is stepped once as the run begins, armed, so that the piece stands where its kind keeps
  // it before the first tick is drawn. An armed piece's step places it and does nothing else
  begin(world, context) {
    const list = context.level.play.setPieces
    if (!list) return
    for (let place = 0; place < list.length; place++) {
      const kind = kindOf(list[place], context)
      if (kind) kind.step(world, place, list[place], numbersFor(context.tuning, 'setPieces', list[place].kind), context)
    }
  },
  run(world, context) {
    const play = context.level.play
    const list = play.setPieces
    if (!list || list.length === 0) return
    for (let place = 0; place < list.length; place++) {
      const state = world.setPieces[place]
      if (state.stage === 'armed' && freed(world, play, place)) {
        state.stage = 'acting'
        state.since = world.tick
      }
      const kind = kindOf(list[place], context)
      if (kind) kind.step(world, place, list[place], numbersFor(context.tuning, 'setPieces', list[place].kind), context)
    }
  },
}
