import { Fn, instanceIndex, int, ivec2, normalLocal, positionLocal, textureLoad, vertexIndex } from 'three/tsl'
import { DataTexture, FloatType, NearestFilter, NodeMaterial, RGBAFormat, RedFormat } from 'three/webgpu'
import type { InstancedMesh } from 'three/webgpu'
import type { LookContext, PlayView } from '../look.ts'
import type { CrowdSkin } from './skin.ts'

// The near band blends a skin's poses for each instance, so that neighbours are out of step with one another.
// The poses are morph targets made in code: each is the near shape with its vertices moved, kept as how far
// each vertex moves. How much of each pose an instance takes is worked out here on the CPU at every frame, from
// the game's time and the instance's own phase, and written to the mesh's morphTexture, a row an instance, in
// the layout InstancedMesh.setMorphAt writes.
//
// The vertex stage that reads them is this file's own, and not three's. three 0.187 chooses, as it builds a
// material, between the weights of each instance and the one set of the whole mesh, by whether the mesh then
// draws more than one instance; nothing rebuilds the material when the count changes, and a mesh that holds a
// weight for each instance has no set of its own to fall back to, so the build throws. A level starts with one
// unit and its materials are built before its first tick, so by three's way the mass would never take a pose.
// So the near shape is given no morph targets as three knows them: the poses stand in a texture of this file's,
// and a few lines laid before the drawer's own in the material's position add them, whatever the count

export interface Poser {
  // Blends the poses for each of the mesh's first count instances, at the instant drawn. phases holds each
  // instance's own phase of motion, in the mesh's order. It makes nothing
  pose(count: number, phases: Float32Array, play: PlayView): void
  dispose(): void
}

// How long one cycle of a skin's poses takes, in the world's seconds: from the first pose through each of the
// others and round to the first again. A skin with one pose swings between its shape at rest and the pose
const cycleSeconds = 0.8
// The widest a row of the poses' texture is: a shape of more vertices takes several rows a pose
const widest = 1024
// A tier poses so many instances. Where more are drawn, which of them are posed is told by a number drawn from
// each one's own phase, so that the same units are posed from one frame to the next wherever they stand in the
// mesh's order, and they are spread through the crowd. An instance within this share of the line between the
// posed and the rest takes its pose in part, so that none snaps as the count changes
const edge = 0.05
const pickBy = 53
const pickFrom = 0.37

// What poses the near band's mesh of a skin, made once the drawer has made the mesh and before it is first
// drawn, or null where the skin has no poses or the tier draws none
export const createPoser: (mesh: InstancedMesh, skin: CrowdSkin, context: LookContext) => Poser | null = (mesh, skin, context) => {
  const most = Math.floor(context.quality.poses)
  if (!skin.poses || !(most > 0)) return null
  const poses = skin.poses(context)
  if (poses.length === 0) return null
  const shape = mesh.geometry
  const material = mesh.material
  const rest = shape.getAttribute('position')
  const restNormal = shape.hasAttribute('normal') ? shape.getAttribute('normal') : null
  // Only the vertices' places and normals are read of a pose, below, and none is ever drawn
  const done = (): void => poses.forEach((pose) => pose.dispose())
  if (Array.isArray(material) || !(material instanceof NodeMaterial) || !material.positionNode) {
    done()
    throw new Error('The near shape was not laid on the strip before its poses were asked for.')
  }
  const laid = material.positionNode
  if (poses.some((pose) => pose.getAttribute('position')?.count !== rest.count)) {
    done()
    throw new Error("A pose has not the near shape's own vertices.")
  }

  // The poses, as how far each vertex moves from the shape at rest and how far its normal turns: a row of
  // texels a pose for each, or several rows where the shape has more vertices than a row is wide
  const vertices = rest.count
  const width = Math.min(vertices, widest)
  const rows = Math.ceil(vertices / width)
  const kinds = restNormal ? 2 : 1
  const moves = new Float32Array(width * rows * kinds * poses.length * 4)
  poses.forEach((pose, place) => {
    const position = pose.getAttribute('position')
    const normal = restNormal && pose.hasAttribute('normal') ? pose.getAttribute('normal') : null
    for (let vertex = 0; vertex < vertices; vertex++) {
      const to = (place * kinds * rows * width + vertex) * 4
      moves[to] = position.getX(vertex) - rest.getX(vertex)
      moves[to + 1] = position.getY(vertex) - rest.getY(vertex)
      moves[to + 2] = position.getZ(vertex) - rest.getZ(vertex)
      if (!restNormal || !normal) continue
      const turned = to + rows * width * 4
      moves[turned] = normal.getX(vertex) - restNormal.getX(vertex)
      moves[turned + 1] = normal.getY(vertex) - restNormal.getY(vertex)
      moves[turned + 2] = normal.getZ(vertex) - restNormal.getZ(vertex)
    }
  })
  done()
  const targets = new DataTexture(moves, width, rows * kinds * poses.length, RGBAFormat, FloatType)
  targets.minFilter = targets.magFilter = NearestFilter
  targets.generateMipmaps = false
  targets.needsUpdate = true

  // The weights: a row an instance, the shape at rest's own, which stays whole since a pose is kept as what it
  // adds to the shape, and then a weight for each pose, as setMorphAt lays them. The mesh holds the texture, and
  // lets it go when the drawer takes the mesh down
  const capacity = mesh.instanceMatrix.count
  const across = poses.length + 1
  const weights = new Float32Array(across * capacity)
  for (let instance = 0; instance < capacity; instance++) weights[instance * across] = 1
  const blended = new DataTexture(weights, across, capacity, RedFormat, FloatType)
  blended.minFilter = blended.magFilter = NearestFilter
  blended.generateMipmaps = false
  blended.needsUpdate = true
  mesh.morphTexture = blended

  // The vertex's own texel of each pose, and the instance's own weight for it. The drawer's laying of the shape
  // on the strip, and the skin's motion before that, then go on from where the poses leave the vertex
  material.positionNode = Fn((builder) => {
    const vertex = int(vertexIndex)
    const column = vertex.mod(width)
    const row = vertex.div(width)
    const instance = int(instanceIndex)
    const turns = restNormal !== null && builder.geometry.hasAttribute('normal')
    for (let place = 0; place < poses.length; place++) {
      const weight = textureLoad(blended, ivec2(place + 1, instance)).r.toVar()
      positionLocal.addAssign(textureLoad(targets, ivec2(column, row.add(place * kinds * rows))).xyz.mul(weight))
      if (turns) normalLocal.addAssign(textureLoad(targets, ivec2(column, row.add((place * kinds + 1) * rows))).xyz.mul(weight))
    }
    return laid
  })()

  // The moments of a cycle: the poses in their order, or the shape at rest and then the one pose
  const moments = poses.length > 1 ? poses.length : 2
  return {
    pose(count, phases, play) {
      const drawn = Math.min(count, capacity)
      if (drawn === 0) return
      // The share of those drawn that the tier poses, with the soft line's width over it so that about so many
      // are posed in full
      const share = drawn > most ? most / drawn + edge / 2 : 2
      const turned = play.time / cycleSeconds
      for (let instance = 0; instance < drawn; instance++) {
        const phase = phases[instance]
        const at = instance * across
        const picked = phase * pickBy + pickFrom
        const strength = Math.min(1, Math.max(0, (share - (picked - Math.floor(picked))) / edge))
        const cycle = turned + phase
        const moment = (cycle - Math.floor(cycle)) * moments
        const from = Math.min(moments - 1, Math.floor(moment))
        const into = moment - from
        const eased = into * into * (3 - 2 * into) * strength
        for (let place = 1; place < across; place++) weights[at + place] = 0
        if (poses.length > 1) {
          weights[at + 1 + from] = strength - eased
          weights[at + 1 + ((from + 1) % moments)] += eased
        } else weights[at + 1] = from === 0 ? eased : strength - eased
      }
      blended.needsUpdate = true
    },
    dispose() {
      targets.dispose()
      material.positionNode = laid
      // The drawer takes the mesh down first, which lets the weights go: this is for a mesh that still stands
      if (mesh.morphTexture === blended) {
        blended.dispose()
        mesh.morphTexture = null
      }
    },
  }
}
