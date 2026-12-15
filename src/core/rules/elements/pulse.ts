import { longAgo } from '../world.ts'
import type { Element } from './element.ts'

interface PulseSpec {
  // The most it multiplies the flow by, at the middle of its length, the world's seconds it lasts, and the
  // world's seconds from one pulse's start to the next for one that comes again, where the level sets them for
  // itself
  readonly surge?: number
  readonly lasts?: number
  readonly every?: number
}

interface PulseNumbers {
  surge: number
  lasts: number
}

// Where a pulse keeps, among its own four numbers, the world's seconds at which it last began, and how far it
// is through its length, 0 to 1, which its drawing reads
const begun = 0
const passed = 1

// Those four numbers are kept to about seven figures, so a time read back from them may be a few millionths of a
// second off: a span is taken as reached within this, far under a tick
const near = 1e-4

// A pulse: a surge in the flow along the strip, which carries the mass faster for its length and no longer. The
// flow swells from 1 to the pulse's surge and falls back, eased at both ends, and stands at 1 again from the
// tick its length has passed. It begins when its window opens, or with the level where it has none, and comes
// again every so often where the level says so. It does no harm and has no footprint: a look draws it from the
// flow. It is the one thing that writes the flow, so a level lays its pulses one at a time
export const pulse: Element<PulseSpec, PulseNumbers> = {
  built: true,
  tuning: { surge: 1.5, lasts: 0.5 },
  footprint: 'none',
  step(world, hazard, spec, numbers) {
    const state = world.hazards[hazard]
    if (state.stage === 'waiting') {
      const again = spec.every !== undefined && state.since !== longAgo && world.time - state.state[begun] >= spec.every - near
      if (state.since !== longAgo && !again) return
      state.stage = 'striking'
      state.since = world.tick
      state.state[begun] = world.time
    }
    if (state.stage !== 'striking') return
    const through = (world.time - state.state[begun]) / (spec.lasts ?? numbers.lasts)
    if (through < 1 - near) {
      const swell = Math.sin(Math.PI * through)
      state.state[passed] = through
      world.flow = 1 + ((spec.surge ?? numbers.surge) - 1) * swell * swell
      return
    }
    world.flow = 1
    state.state[passed] = 0
    state.stage = spec.every === undefined ? 'done' : 'waiting'
    state.since = world.tick
  },
  validate(spec) {
    const faults: string[] = []
    const lasts = spec.lasts
    if (spec.surge !== undefined && !(spec.surge > 0)) faults.push(`A pulse's surge, ${spec.surge}, is not above 0.`)
    if (lasts !== undefined && !(lasts > 0)) faults.push(`A pulse lasts ${lasts} seconds, which is not above 0.`)
    if (spec.every !== undefined && !(spec.every > 0)) faults.push(`A pulse comes again every ${spec.every} seconds, which is not above 0.`)
    else if (spec.every !== undefined && lasts !== undefined && spec.every < lasts) faults.push(`A pulse comes again every ${spec.every} seconds, sooner than the ${lasts} it lasts.`)
    return faults
  },
}
