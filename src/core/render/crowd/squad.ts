// Not built yet.
import type { BufferGeometry, Mesh, NodeMaterial } from 'three/webgpu'
import type { Crowd } from '../../rules/world.ts'
import type { StageContext } from '../drawer.ts'
import type { PlayView } from '../look.ts'
import type { CrowdShape, CrowdSkin } from './skin.ts'

// A squad is the bodies of one group of the level's that stand in the near band, drawn in step on one shared
// skeleton: a skinned draw of its own for each squad, each on its own phase, and as many squads as the tier
// draws. Until it is built there are none, and a skin's figure is not drawn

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

// The squads of a skin with a figure, from the near shape the drawer already built of it, or null where the skin
// has no figure or the tier draws no squad
export const createSquads: (stage: StageContext, skin: CrowdSkin, shape: CrowdShape) => Squads | null = () => null
