import type { Blocker } from '../../rules/level.ts'
import type { BlockerState } from '../../rules/world.ts'

// How near a binding came to breaking, for a lost level's result: of the blockers that free a set piece, those
// hurt and not broken, and of them the one with the least share of its count left, with that count and its full
// count. Nothing where each is whole, broken, or tied again and whole, or where the level frees no set piece
export function nearestBinding(blockers: readonly Blocker[] | undefined, states: readonly BlockerState[]): { count: number; full: number } | null {
  let nearest: { count: number; full: number } | null = null
  for (let place = 0; place < (blockers?.length ?? 0) && place < states.length; place++) {
    const spec = blockers?.[place]
    const state = states[place]
    if (!spec?.frees?.setPieces?.length || state.broken || !(spec.count > 0)) continue
    const count = Math.ceil(state.count)
    if (count >= spec.count || count <= 0) continue
    if (!nearest || count / spec.count < nearest.count / nearest.full) nearest = { count, full: spec.count }
  }
  return nearest
}
