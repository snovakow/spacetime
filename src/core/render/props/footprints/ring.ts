import { CircleGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicNodeMaterial, RingGeometry, Vector3 } from 'three/webgpu'
import type { HazardState } from '../../../rules/world.ts'
import type { StripFrame } from '../../strip/shape.ts'
import type { PropSkin } from '../skin.ts'

// The plain ring: a hazard that strikes inside a circle on the strip is drawn as that circle's edge, and a disc
// within it that grows from its middle as the warning runs out, which a kind with this footprint keeps in its
// second number as the share of the warning passed. Whole as it strikes, and in the colour of a loss. Nothing is
// drawn while it waits or once it is done

// How far over the strip it lies, so that it is not lost in the strip's own surface, and how wide its edge is,
// as a share of its radius
const lift = 0.04
const edge = 0.12
// The faces of a circle, which a ring a few units across shows smooth with
const segments = 48

export const ring: PropSkin<HazardState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  // Both lie flat, facing up off the strip
  const edgeGeometry = new RingGeometry(1 - edge, 1, segments).rotateX(-Math.PI / 2)
  const discGeometry = new CircleGeometry(1 - edge, segments).rotateX(-Math.PI / 2)
  const edgeMaterial = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide })
  const discMaterial = new MeshBasicNodeMaterial({ transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide })
  const edges = new InstancedMesh(edgeGeometry, edgeMaterial, room)
  const discs = new InstancedMesh(discGeometry, discMaterial, room)
  edges.add(discs)
  const warned = new Color(context.palette.hazard)
  const struck = new Color(context.palette.loss)
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  // Every place starts with no size, and with its colours set, so that the colours are part of what is built
  // before the run starts and not of what a strike first shows
  matrix.makeScale(0, 0, 0)
  for (const mesh of [edges, discs]) {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    for (let index = 0; index < room; index++) {
      mesh.setMatrixAt(index, matrix)
      mesh.setColorAt(index, warned)
    }
  }
  // What was last written of each, so that one that has not changed is not sent again: where it stands, its
  // radius, the disc's share of it, and whether it strikes
  const written = new Float64Array(room * 5).fill(NaN)

  function lay(mesh: InstancedMesh, index: number, radius: number): void {
    context.shape.frame(written[index * 5], written[index * 5 + 1], frame)
    frame.origin.addScaledVector(frame.up, lift)
    matrix.makeBasis(frame.across.multiplyScalar(radius), frame.up, frame.along.multiplyScalar(-radius)).setPosition(frame.origin)
    mesh.setMatrixAt(index, matrix)
    mesh.instanceMatrix.needsUpdate = true
  }

  return {
    object: edges,
    set(index, hazard) {
      const shown = hazard.stage === 'warning' || hazard.stage === 'striking'
      const radius = shown ? hazard.width / 2 : 0
      const striking = hazard.stage === 'striking' ? 1 : 0
      const share = striking ? 1 : Math.max(0, Math.min(1, hazard.state[1]))
      const at = index * 5
      if (written[at] === hazard.s && written[at + 1] === hazard.x && written[at + 2] === radius && written[at + 3] === share && written[at + 4] === striking) return
      const turned = written[at + 4] !== striking
      written[at] = hazard.s
      written[at + 1] = hazard.x
      written[at + 2] = radius
      written[at + 3] = share
      written[at + 4] = striking
      lay(edges, index, radius)
      lay(discs, index, radius * share)
      if (turned) {
        const colour = striking ? struck : warned
        edges.setColorAt(index, colour)
        discs.setColorAt(index, colour)
        if (edges.instanceColor) edges.instanceColor.needsUpdate = true
        if (discs.instanceColor) discs.instanceColor.needsUpdate = true
      }
    },
    show(count) {
      edges.count = count
      discs.count = count
    },
    dispose() {
      edgeGeometry.dispose()
      discGeometry.dispose()
      edgeMaterial.dispose()
      discMaterial.dispose()
      edges.dispose()
      discs.dispose()
    },
  }
}
