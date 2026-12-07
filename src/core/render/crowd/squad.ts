import { BufferGeometry } from 'three/webgpu'
import type { Mesh, NodeMaterial } from 'three/webgpu'
import { noGroup } from '../../rules/world.ts'
import type { Crowd } from '../../rules/world.ts'
import type { StageContext } from '../drawer.ts'
import { stand } from '../kit/figure.ts'
import type { Stood } from '../kit/figure.ts'
import type { PlayView } from '../look.ts'
import type { CrowdShape, CrowdSkin } from './skin.ts'

// A squad is the bodies of one group of the level's that stand in the near band, drawn in step on one shared
// skeleton: a skinned draw of its own for each squad, each on its own phase, and as many squads as the tier
// draws. The squads are the groups that stand in the near band, the first of the level's list first; the bodies
// of a group past the tier's squads, and a body of no group, are drawn in the near shape as before.
//
// A squad's phase is its group's own: the turn that spreads phases most evenly, taken once for each entry of the
// level's bodies. It is not a row's phase. A squad has one skeleton and so one phase, and whichever row's it
// took, the whole squad would jump in its stride when that row was shot or left the near band; a group is what
// a row keeps for life, so nothing jumps at a removal, and two squads are out of step with one another. What a
// skin's motion adds in the vertex stage still reads each row's own phase, so a skin that marches its squads in
// step moves them by its figure's clip and gives no motion that reads a phase.
//
// One skeleton, many instances. three draws any mesh that holds a count as so many instances, a skinned mesh
// among them, and the crowd lays each instance on the strip from its own buffers, so a squad's mesh needs no
// matrix for each instance and is not flagged as an instanced mesh, which three's own example of this does and
// marks as a hack to resolve. Two traps come with that example's way. A skinned mesh flagged so must have its
// instanceColor set to null, since three reads one that is not null as a colour for each instance, and a
// skinned mesh has none at all: not flagged, a squad's mesh is never asked for it. And three leaves a skinned
// mesh out of a frame by the sphere about the one figure at the mesh's own place, which says nothing of where
// its instances stand: so a squad's mesh is never left out, here as in the drawer

// One squad's draw. The drawer gives its geometry the instances' buffers, lays it on the strip and sets how many
// it draws, as it does for a mesh of its own
export type SquadMesh = Mesh<BufferGeometry, NodeMaterial> & { count: number }

export interface Squads {
  // A mesh for each squad the tier draws
  readonly meshes: readonly SquadMesh[]
  // Picks the squads among a skin's near band, which is the first near of rows: it moves the rows of the first
  // squad to the front of the list, then the second's, and so on, leaves the rest behind them in the near shape,
  // and writes how many rows each squad draws. It makes nothing
  pick(crowd: Crowd, rows: Uint32Array, near: number, counts: Uint32Array): void
  // Poses each squad's skeleton for the instant drawn
  pose(play: PlayView): void
  // The spread of the phases of motion within one squad, which is none where it moves in step
  readonly spread: number
  dispose(): void
}

// The turn that spreads phases taken one after another most evenly, as the rules spread their rows'
const golden = 0.6180339887498949

// The squads of a skin with a figure, from the near shape the drawer already built of it, or null where the skin
// has no figure or the tier draws no squad
export const createSquads: (stage: StageContext, skin: CrowdSkin, shape: CrowdShape) => Squads | null = (stage, skin, shape) => {
  const look = stage.look()
  const most = Math.floor(look.quality.squads)
  const groups = look.level?.play.bodies?.length ?? 0
  const figure = skin.figure
  if (!figure || !(most > 0) || groups === 0) return null
  if (!shape.geometry.hasAttribute('skinIndex') || !shape.geometry.hasAttribute('skinWeight')) throw new Error("A skin with a figure gives its near shape the bones each vertex follows, as the kit's figure.weigh does.")
  const clip = Object.values(figure.clips)[0]
  if (!clip) throw new Error('A skin with a figure gives the figure a clip, since its squads play the first.')

  // Each squad draws the near shape from a geometry of its own, since the drawer gives each its own instances:
  // everything else of the shape is shared with the near band's, and nothing is copied. Its material is the near
  // shape's again, so that the drawer lays each on the strip apart
  const stood: Stood[] = []
  const meshes: SquadMesh[] = []
  for (let squad = 0; squad < most; squad++) {
    const geometry = new BufferGeometry()
    for (const [name, attribute] of Object.entries(shape.geometry.attributes)) geometry.setAttribute(name, attribute)
    geometry.setIndex(shape.geometry.getIndex())
    const one = stand(geometry, shape.material.clone(), figure)
    one.mesh.frustumCulled = false
    stood.push(one)
    meshes.push(Object.assign(one.mesh, { count: 0 }))
  }

  // How many rows of the near band each group has, the squad each group is drawn as, or none, and the group
  // each squad draws: kept so that a picking makes nothing
  const tally = new Uint32Array(groups)
  const squadOf = new Int8Array(groups)
  const groupOf = new Int32Array(most).fill(-1)

  return {
    meshes,
    spread: 0,
    pick(crowd, rows, near, counts) {
      const group = crowd.group
      tally.fill(0)
      for (let place = 0; place < near; place++) {
        const of = group[rows[place]]
        if (of !== noGroup && of < groups) tally[of] += 1
      }
      let chosen = 0
      for (let of = 0; of < groups; of++) {
        squadOf[of] = tally[of] > 0 && chosen < most ? chosen : -1
        if (squadOf[of] >= 0) groupOf[chosen++] = of
      }
      for (let squad = chosen; squad < most; squad++) groupOf[squad] = -1
      counts.fill(0)
      let front = 0
      for (let squad = 0; squad < chosen; squad++) {
        for (let place = front; place < near; place++) {
          const row = rows[place]
          const of = group[row]
          if (of === noGroup || of >= groups || squadOf[of] !== squad) continue
          rows[place] = rows[front]
          rows[front] = row
          front += 1
          counts[squad] += 1
        }
      }
    },
    pose(play) {
      for (let squad = 0; squad < most; squad++) {
        const of = groupOf[squad]
        if (of < 0) continue
        stood[squad].pose(play.time + ((of * golden) % 1) * clip.seconds)
      }
    },
    dispose() {
      for (const one of stood) {
        one.dispose()
        one.mesh.geometry.dispose()
        one.mesh.material.dispose()
      }
    },
  }
}
