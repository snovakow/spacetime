import { noGroup, spawn } from '../world.ts'
import type { Behaviour } from './behaviour.ts'

interface MultiplySpec {
  // The world's seconds between one doubling and the next, where the level sets that for itself
  readonly every?: number
  // The most strength its colony grows to, where the level sets that for itself
  readonly most?: number
}

interface MultiplyNumbers {
  every: number
  most: number
  // How far from itself a body sets its young down
  apart: number
}

// Where a body keeps its clock and its mark among its four numbers: the world's seconds since it last divided,
// and what a prey rule has marked it with, which its young are born with
const clock = 0
const mark = 2

// A clock is kept to about seven figures, so a time read back from it may be a few millionths of a second off:
// a span is taken as reached within this, far under a tick
const near = 1e-4

const turn = Math.PI * 2

// A body that multiplies stands where it is and divides on its clock: each time its span has passed it sets one
// young down beside it, as strong as itself, of its own cast and group and with its own mark. The bodies a
// level lays start their clocks together and each of the young starts its own as it is born, so a colony left
// alone doubles on the clock, and a colony the level counts is seen to. A colony stops at the most its level
// gives it: a body whose turn finds no room waits out another span. A body of no group has no colony, and
// divides while the crowd has room
export const multiply: Behaviour<MultiplySpec, MultiplyNumbers> = {
  built: true,
  tuning: { every: 4, most: 64, apart: 0.3 },
  move(world, body, spec, numbers, context) {
    const bodies = world.bodies
    const at = body * 4
    const waited = bodies.state[at + clock] + context.dt
    if (waited < (spec.every ?? numbers.every) - near) {
      bodies.state[at + clock] = waited
      return
    }
    bodies.state[at + clock] = 0
    const strength = bodies.strength[body]
    const group = bodies.group[body]
    const tallied = group !== noGroup && group * 3 < world.groups.length
    if (tallied && world.groups[group * 3] + strength > (spec.most ?? numbers.most)) return
    // The young are set down round their parents by their own phases, which spread evenly, and the bodies' own
    // push then parts them, so a colony swells outwards from where it stood
    const young = spawn(bodies, bodies.s[body], bodies.x[body], strength, bodies.type[body], group)
    if (young < 0) return
    const angle = bodies.phase[young] * turn
    bodies.s[young] += Math.cos(angle) * numbers.apart
    bodies.x[young] += Math.sin(angle) * numbers.apart
    bodies.state[young * 4 + mark] = bodies.state[at + mark]
    // The tally is kept as the colony grows, so that the bodies whose turn comes later in the tick find the
    // room there is
    if (tallied) world.groups[group * 3] += strength
  },
  validate(spec) {
    const faults: string[] = []
    if (spec.every !== undefined && !(spec.every > 0)) faults.push(`A body that multiplies does so every ${spec.every} seconds, which is not above 0.`)
    if (spec.most !== undefined && !(spec.most >= 1)) faults.push(`A colony grows to ${spec.most} at the most, which is not 1 or more.`)
    return faults
  },
}
