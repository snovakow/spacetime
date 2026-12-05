import { holds } from '../strip.ts'
import type { GateWay } from './way.ts'

interface MovesSpec {
  // How far across the strip it swings, from one end of its way to the other
  readonly span: number
  // The world's seconds one swing there and back takes
  readonly period: number
}

// A gate that moves swings across the strip about the place its level gives it, in the world's own time, so
// the pace scales it. It is taken where it stands when the centre comes to it
export const moves: GateWay<MovesSpec> = {
  built: true,
  tuning: {},
  move(world, gate, spec, _numbers, context) {
    world.gates[gate].x = context.level.play.gates[gate].x + (spec.span / 2) * Math.sin((world.time / spec.period) * Math.PI * 2)
  },
  validate(spec, gate, level) {
    const faults: string[] = []
    if (!(spec.span > 0)) faults.push(`Gate ${gate} moves across ${spec.span}, which is not above 0.`)
    if (!(spec.period > 0)) faults.push(`Gate ${gate} moves once in ${spec.period} seconds, which is not above 0.`)
    const play = level.play
    const data = play?.gates[gate]
    if (play && data && spec.span > 0 && !holds(play.strip, data.s, data.x, data.width + spec.span)) faults.push(`Gate ${gate} moves off the strip.`)
    return faults
  },
}
