import { Fn, cos, normalLocal, positionLocal, sin, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { InstanceNodes } from '../crowd/skin.ts'
import type { LookContext } from '../look.ts'

// A motion moves every instance of a crowd in the vertex stage, which is the cheapest motion there is: no buffer
// is written for it. It gives a vertex's place in its shape's own frame, x across the strip, y up off it and z
// towards the strip's near end, from the vertex's place at rest, the instance it belongs to and the game's time,
// which the context's nodes hold. A motion reads the vertex's place at rest as positionLocal, and one that turns
// the shape turns its normal with it
export type Motion = (instance: InstanceNodes, context: LookContext) => Node<'vec3'>

const turn = Math.PI * 2

// How far an instance is through a cycle that takes place rate times in one of the world's seconds, as an angle.
// Each instance is out of step with its neighbours by its own phase
const cycle = (instance: InstanceNodes, context: LookContext, rate: number): Node<'float'> => context.nodes.time.mul(rate).add(instance.phase).mul(turn)

// Hops: up off the strip and down again, this high, rate times a second
export function bob(height: number, rate: number): Motion {
  return (instance, context) => positionLocal.add(vec3(0, sin(cycle(instance, context, rate * 0.5)).abs().mul(height), 0))
}

// Leans from side to side about its foot, this far across at a height of one, rate times a second
export function sway(lean: number, rate: number): Motion {
  return (instance, context) => positionLocal.add(vec3(sin(cycle(instance, context, rate)).mul(lean).mul(positionLocal.y), 0, 0))
}

// Swells and shrinks about its foot, by this share of its size, rate times a second
export function throb(share: number, rate: number): Motion {
  return (instance, context) => positionLocal.mul(sin(cycle(instance, context, rate)).mul(share).add(1))
}

// Turns about its own upright, rate times a second, and its normal with it
export function spin(rate: number): Motion {
  return (instance, context) =>
    Fn((builder) => {
      const angle = cycle(instance, context, rate).toVar()
      const c = cos(angle).toVar()
      const s = sin(angle).toVar()
      if (builder.geometry.hasAttribute('normal')) {
        const normal = normalLocal.toVar()
        normalLocal.assign(vec3(normal.x.mul(c).add(normal.z.mul(s)), normal.y, normal.z.mul(c).sub(normal.x.mul(s))))
      }
      return vec3(positionLocal.x.mul(c).add(positionLocal.z.mul(s)), positionLocal.y, positionLocal.z.mul(c).sub(positionLocal.x.mul(s)))
    })()
}

// Grows with its type: a unit's rank, so that one which stands for ten is seen to. Each type up is this share
// larger
export function ranked(share: number): Motion {
  return (instance) => positionLocal.mul(instance.type.mul(share).add(1))
}

// Several motions, one after another: each moves the vertex from where the one before left it
export function chain(...motions: readonly Motion[]): Motion {
  return (instance, context) =>
    Fn(() => {
      for (let place = 0; place < motions.length - 1; place++) positionLocal.assign(motions[place](instance, context))
      return motions.length > 0 ? motions[motions.length - 1](instance, context) : positionLocal
    })()
}
