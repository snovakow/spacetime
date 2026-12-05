import type { Behaviour } from './behaviour.ts'

interface AdvanceSpec {
  // How far it walks in one of the world's seconds, where the level sets that for itself
  readonly speed?: number
}

interface AdvanceNumbers {
  speed: number
}

// A body that advances walks towards the strip's near end, whichever way the mass is heading: it comes at a
// mass on its way out, and follows one that has turned
export const advance: Behaviour<AdvanceSpec, AdvanceNumbers> = {
  built: true,
  tuning: { speed: 3 },
  move(world, body, spec, numbers, context) {
    world.bodies.s[body] -= (spec.speed ?? numbers.speed) * context.dt
  },
  validate: (spec) => (spec.speed === undefined || spec.speed > 0 ? [] : [`A body that advances does so at ${spec.speed}, which is not above 0.`]),
}
