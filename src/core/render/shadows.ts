import { Fn, attribute, color, float, mix, positionGeometry, smoothstep } from 'three/tsl'
import { CircleGeometry, DirectionalLight, DynamicDrawUsage, InstancedInterleavedBuffer, InterleavedBufferAttribute, LOD, Mesh, MeshBasicNodeMaterial, NodeMaterial, Vector3 } from 'three/webgpu'
import type { Light, Object3D } from 'three/webgpu'
import type { World } from '../rules/world.ts'
import type { MakeDrawer } from './drawer.ts'
import type { LookContext } from './look.ts'

// The shadows of what stands on the strip, under the light a look names as its sun: at the tiers that draw one, a
// map fitted to the strip in view, and at the phone tier a disc under each of the mass's units and of the bodies
// that stand near.
//
// Shadows come with a look. A level with no look is the page as it was before there were shadows, drawn plain,
// and it is drawn as it was: it has neither, though the plain light names a sun. A look that gives no light of its
// own, or whose light the options leave out, takes the plain light, and its shadows fall from the plain light's
// sun. A look whose light names no sun has neither, and a look whose own light already casts a shadow is left
// its light as it is. And there is none while a sequence is drawn, where no level stands.
//
// The map is a second view of the scene, from the sun. three picks the form of a large piece, its LOD, anew in
// every view it draws, by how far the piece stands from that view's camera: left to three, a piece would cast
// the shadow of the form the sun's distance picks, and would be counted at that form and not at the one in the
// picture. So this drawer, which is what brings the second view, also sets the form of every large piece once a
// frame, by how far it stands from the rig's camera, and counts them: the kit's large pieces have three's own
// picking off. It does so whichever way the shadows are drawn, and where there are none

// The map's pixels a side
const mapSize = 2048
// How far beside the strip's edges and beyond the stretch in view the map reaches, so that what stands just
// out of the picture still casts into it, and how tall the tallest thing whose shadow is kept whole
const beside = 6
const beyond = 6
const tall = 10
// The places along the stretch that the map is fitted about, which follow a strip that bends
const stations = 9
// The map's reach across and up its own picture is kept to whole steps of this length, and its edges to whole
// pixels of the map, so that a shadow's edge does not crawl as the rig moves along
const grain = 8
// How far a lit face is moved off itself before it is tested against the map, along its normal in the strip's
// units and towards the sun in the map's own depth, so that it does not shadow itself
const normalBias = 0.04
const bias = -0.0004

// A disc: how wide under a unit of the lowest rank, how much wider for each rank, how dark at its middle, how
// far over the strip it lies, and the most bodies that are given one
const discRadius = 0.34
const discRanked = 0.45
const discDark = 0.38
const discLift = 0.02
const discBodies = 1200
// The floats a disc takes in the buffer: where it stood and where it stands, s and x each, then how wide
const stride = 6

// The discs' rows as the renderer holds them. Only the rows drawn are sent, as one range, which the buffer
// keeps for good: three would empty its list of ranges after every sending
class Rows extends InstancedInterleavedBuffer {
  readonly data: Float32Array
  readonly sent = { start: 0, count: 0 }
  constructor(capacity: number) {
    const data = new Float32Array(capacity * stride)
    super(data, stride)
    this.data = data
    this.setUsage(DynamicDrawUsage)
    this.updateRanges.push(this.sent)
  }
  override clearUpdateRanges(): void {}
}

interface Discs {
  readonly mesh: Mesh<CircleGeometry, MeshBasicNodeMaterial> & { count: number }
  readonly rows: Rows
  readonly capacity: number
}

// Whether a thing of the scene casts a shadow and takes one: a mesh that is lit and solid. What is drawn part
// clear, a card, a label or a spark, and what is drawn in one flat colour, neither casts nor takes
const solid = (object: Object3D): object is Mesh => {
  if (!(object instanceof Mesh)) return false
  const material: unknown = object.material
  return material instanceof NodeMaterial && !(material instanceof MeshBasicNodeMaterial) && material.lights && !material.transparent && material.depthWrite
}

export const shadows: MakeDrawer = (context) => {
  const { renderer, scene, camera, nodes } = context

  let look: LookContext | null = null
  let world: World | null = null
  // The large pieces under the scene, found at each take
  let pieces: LOD[] = []
  // The sun whose map this drawer fits, where it does
  let sun: DirectionalLight | null = null
  // Whether what casts and what takes a shadow is still to be marked, which waits for the first frame after a
  // take: the drawers after this one build what they draw in their own takes
  let unmarked = false
  let discs: Discs | null = null

  const eye = new Vector3()
  const aim = new Vector3()
  const point = new Vector3()

  function clear(): void {
    if (sun) {
      sun.castShadow = false
      sun.shadow.dispose()
    }
    sun = null
    unmarked = false
    if (discs) {
      discs.mesh.removeFromParent()
      discs.mesh.geometry.dispose()
      discs.mesh.material.dispose()
    }
    discs = null
    pieces = []
    look = null
    world = null
  }

  // The discs: one instanced draw of a soft dark round, laid flat on the strip in the vertex stage from each
  // row's place, as the crowd's own shapes are laid
  function createDiscs(within: LookContext, capacity: number): Discs {
    const rows = new Rows(capacity)
    const geometry = new CircleGeometry(1, 14)
    geometry.deleteAttribute('normal')
    geometry.setAttribute('discPlace', new InterleavedBufferAttribute(rows, 4, 0))
    geometry.setAttribute('discSize', new InterleavedBufferAttribute(rows, 2, 4))
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    const placed = attribute('discPlace', 'vec4')
    const size = attribute('discSize', 'vec2')
    material.positionNode = Fn(() => {
      const at = mix(placed.xy, placed.zw, nodes.alpha)
      const frame = within.shape.frameNode(at.x, at.y)
      return frame.origin.add(frame.across.mul(positionGeometry.x.mul(size.x))).add(frame.along.mul(positionGeometry.y.mul(size.x))).add(frame.up.mul(discLift))
    })()
    material.colorNode = color('#000000')
    material.opacityNode = smoothstep(float(1), float(0.45), positionGeometry.xy.length()).mul(discDark)
    const mesh = Object.assign(new Mesh(geometry, material), { count: 0 })
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = () => undefined
    // Under everything else that is drawn part clear
    mesh.renderOrder = -1
    scene.add(mesh)
    return { mesh, rows, capacity }
  }

  // Writes a disc for each of the mass's units, and for each body within the crowd's middle band of the rig
  function writeDiscs(to: Discs, from: World, within: LookContext): void {
    const data = to.rows.data
    let drawn = 0
    const units = from.units
    for (let row = 0; row < units.count && drawn < to.capacity; row++) {
      const at = drawn++ * stride
      data[at] = units.lastS[row]
      data[at + 1] = units.lastX[row]
      data[at + 2] = units.s[row]
      data[at + 3] = units.x[row]
      data[at + 4] = discRadius * (1 + discRanked * units.type[row])
    }
    const bodies = from.bodies
    const rigS = context.drawers.rig.s
    const reach = within.quality.bands.middle
    for (let row = 0; row < bodies.count && drawn < to.capacity; row++) {
      if (Math.abs(bodies.s[row] - rigS) >= reach) continue
      const at = drawn++ * stride
      data[at] = bodies.lastS[row]
      data[at + 1] = bodies.lastX[row]
      data[at + 2] = bodies.s[row]
      data[at + 3] = bodies.x[row]
      data[at + 4] = discRadius
    }
    to.mesh.count = drawn
    if (drawn > 0) {
      to.rows.sent.count = drawn * stride
      to.rows.needsUpdate = true
    }
  }

  // Fits the sun's map to the strip in view: the stretch the rig says is in the picture, with what stands beside
  // it and over it, as the sun sees it. three then draws the map from the sun's own place, looking at its aim,
  // so the sun's view is set here the same way and the stretch is measured in it
  function fit(light: DirectionalLight, within: LookContext): void {
    const view = light.shadow.camera
    light.updateWorldMatrix(true, false)
    light.target.updateWorldMatrix(true, false)
    view.position.copy(eye.setFromMatrixPosition(light.matrixWorld))
    view.lookAt(aim.setFromMatrixPosition(light.target.matrixWorld))
    view.updateMatrixWorld()

    const rig = context.drawers.rig
    const from = rig.near - beyond
    const to = Math.max(rig.near, rig.far) + beyond
    const half = (within.level ? within.level.play.strip.width / 2 : 0) + beside
    let left = Infinity
    let right = -Infinity
    let bottom = Infinity
    let top = -Infinity
    let near = Infinity
    let far = -Infinity
    for (let station = 0; station < stations; station++) {
      const s = from + ((to - from) * station) / (stations - 1)
      for (let corner = 0; corner < 4; corner++) {
        within.shape.place(s, corner & 1 ? half : -half, corner & 2 ? tall : 0, point).applyMatrix4(view.matrixWorldInverse)
        if (point.x < left) left = point.x
        if (point.x > right) right = point.x
        if (point.y < bottom) bottom = point.y
        if (point.y > top) top = point.y
        // The view looks down its own -z
        if (-point.z < near) near = -point.z
        if (-point.z > far) far = -point.z
      }
    }
    const wide = Math.ceil((right - left) / grain) * grain
    const high = Math.ceil((top - bottom) / grain) * grain
    const pixelAcross = wide / mapSize
    const pixelUp = high / mapSize
    view.left = Math.floor(left / pixelAcross) * pixelAcross
    view.right = view.left + wide
    view.bottom = Math.floor(bottom / pixelUp) * pixelUp
    view.top = view.bottom + high
    view.near = Math.floor(near / grain) * grain - grain
    view.far = Math.ceil(far / grain) * grain + grain
    view.updateProjectionMatrix()
  }

  return {
    take(taken) {
      clear()
      const within = context.look()
      look = within
      world = taken.run ? taken.run.world : null
      scene.traverse((object) => {
        if (object instanceof LOD) pieces.push(object)
      })

      // None without a look, and none without a run
      const way = taken.run && taken.look ? within.quality.shadows : 'none'
      const named: Light | null = context.drawers.scene.sun
      // The renderer draws shadow maps only at a tier that has them. A light of the look's own that casts is
      // then drawn as the look made it, and what it falls on is marked as the sun's is
      let casts = false
      scene.traverse((object) => {
        if ('isLight' in object && object.castShadow) casts = true
      })
      if (way === 'map' && named instanceof DirectionalLight && !named.castShadow) {
        sun = named
        named.castShadow = true
        named.shadow.mapSize.set(mapSize, mapSize)
        named.shadow.bias = bias
        named.shadow.normalBias = normalBias
        casts = true
      }
      renderer.shadowMap.enabled = way === 'map' && casts
      unmarked = renderer.shadowMap.enabled
      if (way === 'discs' && named && taken.run) discs = createDiscs(within, taken.run.world.units.capacity + Math.min(taken.run.world.bodies.capacity, discBodies))
    },
    draw(frame) {
      // Every large piece's form, by where the rig's camera and the piece stand in this frame: the rig has posed
      // its camera by now, and the scene has moved what a stand carries
      for (let place = 0; place < pieces.length; place++) {
        const piece = pieces[place]
        piece.updateWorldMatrix(true, false)
        piece.update(camera)
      }
      if (!look) return
      if (unmarked) {
        unmarked = false
        scene.traverse((object) => {
          if (!solid(object)) return
          object.castShadow = true
          object.receiveShadow = true
        })
      }
      if (sun) fit(sun, look)
      if (discs && world && frame.stepped) writeDiscs(discs, world, look)
    },
    count(out) {
      for (const piece of pieces) out.lod[piece.getCurrentLevel() === 0 ? 0 : 1] += 1
    },
    dispose() {
      clear()
      renderer.shadowMap.enabled = false
    },
  }
}
