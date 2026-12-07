import { BatchedMesh, InstancedMesh, Matrix4, Object3D, Vector3 } from 'three/webgpu'
import type { BufferGeometry, NodeMaterial } from 'three/webgpu'
import type { Drawing, LookContext } from '../look.ts'
import type { StripFrame } from '../strip/shape.ts'

// Scattered scenery: one shape or a few, laid many times beside the strip or along it, as a forest or a field of
// rock. One shape is drawn as one instanced mesh, and several as one batched mesh, which three draws in one call
// where the backend has a call for many shapes and in one for each shape otherwise. Each is set where it stands
// once, on the CPU, as it is built: scenery does not move

// Where one of the scattered things stands. The maker hands one of these to be filled, and keeps none of it
export interface Place {
  // Its place on the strip, which may lie past the strip's own edges, and how high over it
  s: number
  x: number
  height: number
  // How far it is turned about its own upright, in radians, and a factor on its size
  turn: number
  scale: number
  // Which of the shapes it is, by its place among them
  shape: number
}

export interface Options {
  // The shapes, each standing on its own origin with y up. They share the one material
  readonly shapes: readonly BufferGeometry[]
  readonly material: NodeMaterial
  // How many are laid at the full tier. A lower tier lays the first so many of them, by its own share
  readonly count: number
  // Fills in where one of them stands, by its index: the same place for the same index, whenever it is asked
  place(index: number, out: Place): void
}

// Where one of them stands, as three holds it: the strip's frame at its place, turned about its upright and
// grown by its size
const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
const right = new Vector3()
const back = new Vector3()
function matrixOf(context: LookContext, at: Place, out: Matrix4): Matrix4 {
  context.shape.frame(at.s, at.x, frame)
  const cos = Math.cos(at.turn) * at.scale
  const sin = Math.sin(at.turn) * at.scale
  // A shape's own z lies towards the strip's near end, which is against the frame's way along
  right.copy(frame.across).multiplyScalar(cos).addScaledVector(frame.along, sin)
  back.copy(frame.across).multiplyScalar(sin).addScaledVector(frame.along, -cos)
  frame.origin.addScaledVector(frame.up, at.height)
  return out.makeBasis(right, frame.up.multiplyScalar(at.scale), back).setPosition(frame.origin)
}

// The scenery as a part's drawing, which a part gives back as it is or adds to its own. It takes its shapes and
// its material down with itself. The shapes of one scatter hold the same things for each vertex, as a batched
// mesh asks: all of them a normal, or a colour, or none
export const lay: (context: LookContext, options: Options) => Drawing = (context, options) => {
  const { shapes, material } = options
  const count = Math.max(0, Math.floor(options.count * Math.min(1, context.quality.scenery)))
  const letGo = (): void => {
    for (const shape of shapes) shape.dispose()
    material.dispose()
  }
  if (count === 0 || shapes.length === 0) return { object: new Object3D(), dispose: letGo }

  const at: Place = { s: 0, x: 0, height: 0, turn: 0, scale: 1, shape: 0 }
  const fill = (index: number): Place => {
    at.s = at.x = at.height = at.turn = at.shape = 0
    at.scale = 1
    options.place(index, at)
    return at
  }
  const matrix = new Matrix4()

  if (shapes.length === 1) {
    const mesh = new InstancedMesh(shapes[0], material, count)
    for (let index = 0; index < count; index++) mesh.setMatrixAt(index, matrixOf(context, fill(index), matrix))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    mesh.raycast = () => undefined
    return {
      object: mesh,
      dispose() {
        mesh.dispose()
        letGo()
      },
    }
  }

  // A batched mesh keeps the shapes in buffers of its own, with room for every vertex and corner of them. The
  // instances of one shape are added together, since where the backend has no call for many shapes three draws
  // a run of one shape in one call
  // It also asks that all of its shapes list their corners or that none does: where only some do, the rest are
  // given the list they are drawn by without one, their vertices in order
  if (shapes.some((shape) => shape.getIndex())) for (const shape of shapes) if (!shape.getIndex()) shape.setIndex(Array.from({ length: shape.getAttribute('position').count }, (_, corner) => corner))
  const vertices = shapes.reduce((sum, shape) => sum + shape.getAttribute('position').count, 0)
  const corners = shapes.reduce((sum, shape) => sum + (shape.getIndex()?.count ?? shape.getAttribute('position').count), 0)
  const mesh = new BatchedMesh(count, vertices, corners, material)
  // Nothing of it moves and it is drawn whole, so three neither sorts its instances nor tests each against the
  // view at every frame
  mesh.perObjectFrustumCulled = false
  mesh.sortObjects = false
  const ids = shapes.map((shape) => mesh.addGeometry(shape))
  for (let shape = 0; shape < shapes.length; shape++) {
    for (let index = 0; index < count; index++) {
      const one = fill(index)
      if (Math.min(shapes.length - 1, Math.max(0, Math.floor(one.shape))) !== shape) continue
      mesh.setMatrixAt(mesh.addInstance(ids[shape]), matrixOf(context, one, matrix))
    }
  }
  mesh.computeBoundingSphere()
  mesh.raycast = () => undefined
  return {
    object: mesh,
    dispose() {
      mesh.dispose()
      letGo()
    },
  }
}
