import { Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicNodeMaterial, PlaneGeometry, Vector3 } from 'three/webgpu'
import type { GateState, World } from '../../rules/world.ts'
import type { Drawer, MakeDrawer, StageContext } from '../drawer.ts'
import { toneOf } from '../labels.ts'
import type { Look } from '../look.ts'
import type { StripFrame } from '../strip/shape.ts'
import type { Prop, PropSkin } from './skin.ts'

// The gates, drawn from the rules' own list by the look's skin, or plainly. A gate's label is not the skin's:
// the labels draw it

// What a drawer of one of the rules' lists is told of its list
export interface Listing<T> {
  // The skin's name among the look's things
  readonly name: string
  // The skin the look gives it, and its plain form
  skin(look: Look): PropSkin<T> | undefined
  readonly plain: PropSkin<T>
  // The list itself
  list(world: World): readonly T[]
}

// A drawer for one of the rules' lists: it builds the look's skin with room for the whole list, or the plain one
// where the look gives none, where the options ask for the plain one, or where the look's could not be built;
// hands it each thing of the list when a step is taken; and takes it down again
export function listDrawer<T>(context: StageContext, listing: Listing<T>): Drawer {
  let prop: Prop<T> | null = null
  let world: World | null = null
  let plain = false

  function clear(): void {
    if (prop) {
      prop.object.removeFromParent()
      prop.dispose()
    }
    prop = null
    world = null
  }

  function write(): void {
    if (!prop || !world) return
    const list = listing.list(world)
    for (let place = 0; place < list.length; place++) prop.set(place, list[place])
  }

  return {
    take(taken) {
      clear()
      const run = taken.run
      if (!run) return
      const count = listing.list(run.world).length
      if (count === 0) return
      const look = context.look()
      const given = taken.look && taken.options.without !== listing.name ? listing.skin(taken.look) : undefined
      plain = true
      if (given) {
        try {
          prop = given(look, count)
          plain = false
        } catch (error) {
          context.events.failed(listing.name, error)
        }
      }
      prop ??= listing.plain(look, count)
      world = run.world
      context.scene.add(prop.object)
      prop.show(count)
      write()
    },
    draw(frame) {
      if (!prop) return
      if (frame.stepped) write()
      prop.update?.()
    },
    count(out) {
      if (prop && plain) out.plain.push(listing.name)
    },
    dispose: clear,
  }
}

// How tall a plain gate stands
const height = 2.4

// The plain gate: a pane of light across its width, in the colour of what its label says of the count, greyed
// while it is sealed and gone once it is taken
export const plainGates: PropSkin<GateState> = (context, capacity) => {
  const geometry = new PlaneGeometry(1, 1).translate(0, 0.5, 0)
  const material = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.4, depthWrite: false, side: DoubleSide })
  const mesh = new InstancedMesh(geometry, material, Math.max(1, capacity))
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined

  const tones = { plain: new Color(context.palette.gate), gain: new Color(context.palette.gain), loss: new Color(context.palette.loss) }
  const sealed = new Color(context.palette.remnant)
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  const gates = context.level?.play.gates
  // What was last written of each gate, so that one that has not changed is not sent again: where it stands, and
  // whether it is taken or sealed
  const written = new Float32Array(Math.max(1, capacity) * 3).fill(NaN)

  return {
    object: mesh,
    set(index, gate) {
      const flags = (gate.taken ? 1 : 0) + (gate.sealed ? 2 : 0)
      if (written[index * 3] === gate.s && written[index * 3 + 1] === gate.x && written[index * 3 + 2] === flags) return
      written[index * 3] = gate.s
      written[index * 3 + 1] = gate.x
      written[index * 3 + 2] = flags
      const width = gate.taken ? 0 : (gates?.[index]?.width ?? 1)
      context.shape.frame(gate.s, gate.x, frame)
      matrix.makeBasis(frame.across.multiplyScalar(width), frame.up.multiplyScalar(height), frame.along.negate()).setPosition(frame.origin)
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, gate.sealed ? sealed : tones[toneOf(gate.label)])
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
    show(count) {
      mesh.count = count
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

export const gates: MakeDrawer = (context) => listDrawer(context, { name: 'skins.gates', skin: (look) => look.skins?.gates, plain: plainGates, list: (world) => world.gates })
