// Not built yet.
import type { InstancedMesh } from 'three/webgpu'
import type { LookContext, PlayView } from '../look.ts'
import type { CrowdSkin } from './skin.ts'

// The near band blends a skin's poses for each instance, so that neighbours are out of step with one another.
// Until it is built a skin's poses are not drawn, and the near band moves by its skin's motion alone

export interface Poser {
  // Blends the poses for each of the mesh's first count instances, at the instant drawn. phases holds each
  // instance's own phase of motion, in the mesh's order. It makes nothing
  pose(count: number, phases: Float32Array, play: PlayView): void
  dispose(): void
}

// What poses the near band's mesh of a skin, made once the drawer has made the mesh and before it is first
// drawn, or null where the skin has no poses or the tier draws none
export const createPoser: (mesh: InstancedMesh, skin: CrowdSkin, context: LookContext) => Poser | null = () => null
