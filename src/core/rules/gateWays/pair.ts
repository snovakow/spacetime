import type { GateWay } from './way.ts'

// Gates that come as a pair carry one number between them, and only one of them is taken: taking it takes the
// others with it, on the way out or on the way back. What is given is that number, and any gates that share it
// are one pair
export const pair: GateWay<number> = {
  built: true,
  tuning: {},
  taken(world, gate, spec, context) {
    const gates = context.level.play.gates
    for (let place = 0; place < gates.length; place++) {
      if (place !== gate && gates[place].ways?.pair === spec) world.gates[place].taken = true
    }
  },
  validate(spec, gate, level) {
    if (!Number.isInteger(spec) || spec < 0) return [`Gate ${gate} is of pair ${spec}, which is no whole number from 0.`]
    const others = (level.play?.gates ?? []).filter((other, place) => place !== gate && other.ways?.pair === spec)
    return others.length > 0 ? [] : [`Gate ${gate} is of pair ${spec}, which holds no other gate.`]
  },
}
