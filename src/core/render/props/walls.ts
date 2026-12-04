import { Fn, attribute, mix, normalLocal, positionGeometry } from 'three/tsl'
import { BoxGeometry, InstancedBufferAttribute, Mesh, MeshStandardNodeMaterial } from 'three/webgpu'
import type { WallState } from '../../rules/world.ts'
import type { MakeDrawer } from '../drawer.ts'
import { listDrawer } from './gates.ts'
import type { PropSkin } from './skin.ts'

// The walls that part the strip's lanes, drawn from the rules' own list by the look's skin, or plainly

// How wide and how tall a plain wall is, and how many pieces its length is cut into, so that it follows a strip
// that bends
const width = 0.2
const height = 0.55
const pieces = 24

// The plain wall: a low kerb from where the wall starts to where it ends, laid along the strip in the vertex
// stage, and drawn with no size while the wall is open
export const plainWalls: PropSkin<WallState> = (context, capacity) => {
  const walls = context.level?.play.strip.walls ?? []
  // Four numbers a wall: where it starts and ends along the strip, where it runs across it, and whether it is
  // drawn
  const spans = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4)
  const geometry = new BoxGeometry(width, height, 1, 1, 1, pieces).translate(0, height / 2, 0)
  geometry.setAttribute('wallSpan', spans)
  const material = new MeshStandardNodeMaterial({ color: context.palette.wall, roughness: 0.8 })
  const span = attribute('wallSpan', 'vec4')
  material.positionNode = Fn(() => {
    // The box runs from its own z of a half, at the wall's start, to minus a half at its end
    const frame = context.shape.frameNode(mix(span.x, span.y, positionGeometry.z.negate().add(0.5)), span.z.add(positionGeometry.x.mul(span.w)))
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y.mul(span.w)))
  })()
  const mesh = new Mesh(geometry, material)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined

  return {
    object: mesh,
    set(index, wall) {
      const data = walls[index]
      const shown = wall.open ? 0 : 1
      // Sent only when it opens or shuts: a wall's place is its level's, and does not change
      if (!data || (spans.getW(index) === shown && spans.getY(index) === data.s[1])) return
      spans.setXYZW(index, data.s[0], data.s[1], data.x, shown)
      spans.needsUpdate = true
    },
    show(count) {
      mesh.count = count
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}

export const walls: MakeDrawer = (context) => listDrawer(context, { name: 'skins.walls', skin: (look) => look.skins?.walls, plain: plainWalls, list: (world) => world.walls })
