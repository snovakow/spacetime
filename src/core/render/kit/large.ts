import { LOD, Matrix4, Mesh, Vector3 } from 'three/webgpu'
import type { BufferGeometry, Material, Object3D } from 'three/webgpu'
import type { Drawing, LookContext } from '../look.ts'
import type { StripFrame } from '../strip/shape.ts'

// A large piece of scenery: one of the few things of a look that are big enough to be worth several forms, a
// full one near the camera and simpler ones further off. It is three's LOD, with three's own picking of the form
// taken off: three picks anew in every view it draws, and the shadows' map is a view from the sun, so a piece
// left to it would cast the shadow of a form it is not drawn in. The stage's shadows drawer picks every piece's
// form instead, once a frame, by how far it stands from the rig's camera, and counts them

// One form of a piece, and how far from the camera it is drawn from, in the strip's units
export interface Level {
  readonly object: Object3D
  readonly from: number
}

export interface Options {
  // Its forms, the fullest first, which is drawn from no distance at all
  readonly levels: readonly Level[]
  // Where it stands on the strip, which may lie past the strip's own edges, and how high over it
  readonly s: number
  readonly x: number
  readonly height?: number
  // How far it is turned about its own upright, in radians
  readonly turn?: number
}

const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
const right = new Vector3()
const back = new Vector3()
const basis = new Matrix4()

// The piece as a part's drawing, which a part gives back as it is or adds to its own. It takes the geometries
// and the materials of its forms down with itself, and the stage counts which form it stands at. Until the stage
// has picked, it stands in its fullest form
export const piece: (context: LookContext, options: Options) => Drawing = (context, options) => {
  const lod = new LOD()
  lod.autoUpdate = false
  const levels = options.levels
  levels.forEach((level, place) => {
    lod.addLevel(level.object, place === 0 ? 0 : level.from)
    level.object.visible = place === 0
  })

  // It stands in the strip's own frame at its place, turned about its upright, its own z towards the strip's
  // near end. It does not move, so it is set once
  context.shape.frame(options.s, options.x, frame)
  const turn = options.turn ?? 0
  right.copy(frame.across).multiplyScalar(Math.cos(turn)).addScaledVector(frame.along, Math.sin(turn))
  back.copy(frame.across).multiplyScalar(Math.sin(turn)).addScaledVector(frame.along, -Math.cos(turn))
  lod.quaternion.setFromRotationMatrix(basis.makeBasis(right, frame.up, back))
  lod.position.copy(frame.origin).addScaledVector(frame.up, options.height ?? 0)
  lod.updateMatrix()
  lod.matrixAutoUpdate = false
  lod.raycast = () => undefined

  return {
    object: lod,
    dispose() {
      // A geometry or a material that two forms share is let go once
      const geometries = new Set<BufferGeometry>()
      const materials = new Set<Material>()
      for (const level of levels) {
        level.object.traverse((object: Object3D) => {
          if (!(object instanceof Mesh)) return
          geometries.add(object.geometry)
          for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
        })
      }
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
    },
  }
}
