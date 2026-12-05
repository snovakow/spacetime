import type { Behaviour } from './behaviour.ts'

interface SeekSpec {
  // How far it runs in one of the world's seconds, where the level sets that for itself
  readonly speed?: number
}

interface SeekNumbers {
  speed: number
  // The share by which the quickest of them is quicker than the rest, and the slowest slower: each body keeps
  // its own, so a horde strings out as it runs
  spread: number
}

// A body that seeks makes for the mass's centre, wherever that is and whichever way the mass is heading, so it
// follows a mass that has turned
export const seek: Behaviour<SeekSpec, SeekNumbers> = {
  built: true,
  tuning: { speed: 11, spread: 0.1 },
  move(world, body, spec, numbers, context) {
    const bodies = world.bodies
    const ds = world.centre.s - bodies.s[body]
    const dx = world.centre.x - bodies.x[body]
    const off = Math.sqrt(ds * ds + dx * dx)
    if (off < 1e-6) return
    // A body's own phase of motion sets where it falls between the slowest and the quickest
    const run = Math.min(off, (spec.speed ?? numbers.speed) * (1 + numbers.spread * (2 * bodies.phase[body] - 1)) * context.dt)
    bodies.s[body] += (ds / off) * run
    bodies.x[body] += (dx / off) * run
  },
  validate: (spec) => (spec.speed === undefined || spec.speed > 0 ? [] : [`A body that seeks does so at ${spec.speed}, which is not above 0.`]),
}
