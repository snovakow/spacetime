import { Fn, cameraProjectionMatrix, color, float, mix, modelViewMatrix, normalLocal, normalWorldGeometry, output, positionGeometry, positionLocal, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl'
import { BackSide, BoxGeometry, ConvertNode, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, SphereGeometry, Vector2, Vector3 } from 'three/webgpu'
import type { Light, Node, NodeMaterial } from 'three/webgpu'
import type { MakeDrawer, SceneDrawer } from './drawer.ts'
import type { Drawing, LookContext, Part } from './look.ts'
import { variantOf } from './looks/plain.ts'
import { createMark, disposeMark } from './rig.ts'
import type { StripShape } from './strip/shape.ts'

// The scene builds a look's parts and lays them: its backdrop, its light, its ground, its scenery, its air and
// its finale, each in the look's own form or in the plain one. It lays the fog that keeps to the mass's sight
// over whatever fog the look has, and in a stand it carries the parts with the mass, so that the ground stands
// still while everything the rules hold comes along the strip

const partNames = ['backdrop', 'light', 'ground', 'scenery', 'air', 'finale'] as const
type PartName = (typeof partNames)[number]

// How much of the way out to where sight ends is still fully lit: past it the picture fades, and at the end of
// sight it is dark
const lit = 0.7
// The sky is taken to stand this far off: it is dark while sight ends short of the first number, and whole once
// sight reaches the second
const skyFrom = 150
const skyTo = 300

// How long a piece of the plain ground is along the strip, so that it follows a strip that bends
const pieceLength = 4

// The colour and the size of the scene's own mark of the proofs: a cross fixed to the parts a stand carries
const crossColour = '#00ffff'
const crossPixels = 45

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

// A look hands over its fog and its background as any node, and each is read here as a colour
const colourOf = (node: Node): Node<'vec4'> => new ConvertNode<'vec4'>(node, 'vec4')

// Has a material lay a box along the strip in the vertex stage: the box's own z runs from a half, at the stretch's
// start, to minus a half at its end, its x is a place across the strip and its y a height off it
function along(material: NodeMaterial, shape: StripShape, from: number, to: number): void {
  material.positionNode = Fn(() => {
    const frame = shape.frameNode(mix(float(from), float(to), positionGeometry.z.negate().add(0.5)), positionGeometry.x)
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y))
  })()
}

// The plain backdrop: the sky's one colour
const backdrop: Part = (context) => ({ object: new Group(), background: color(context.palette.sky), dispose() {} })

// The plain light: the sky's own, and a sun high behind the rig's right shoulder
const light: Part = () => {
  const group = new Group()
  const sky = new HemisphereLight('#dfe6ff', '#2a2f3d', 1.5)
  const sun = new DirectionalLight('#ffffff', 2)
  sun.position.set(6, 20, 10)
  // The sun's aim is carried with it, so that its light falls the same way wherever a stand has carried it
  group.add(sky, sun, sun.target)
  return {
    object: group,
    sun,
    dispose() {
      sky.dispose()
      sun.dispose()
    },
  }
}

// The plain ground: the strip as a slab, its top at height 0, between two low kerbs. In a stand it is carried
// with the mass, so it is laid as far behind the strip's start as the strip is long
const ground: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const { width, length } = play.strip
  const from = play.stand ? -length : 0
  const pieces = Math.max(1, Math.ceil((length - from) / pieceLength))

  const slab = new Mesh(new BoxGeometry(width, 0.5, 1, 1, 1, pieces).translate(0, -0.25, 0), new MeshStandardNodeMaterial({ color: context.palette.strip, roughness: 0.9 }))
  const kerbs = [-1, 1].map((side) => new Mesh(new BoxGeometry(0.2, 0.8, 1, 1, 1, pieces).translate(side * (width / 2 + 0.1), 0.15, 0), new MeshStandardNodeMaterial({ color: context.palette.wall, roughness: 0.8 })))
  const meshes = [slab, ...kerbs]
  for (const mesh of meshes) {
    along(mesh.material, context.shape, from, length)
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    group.add(mesh)
  }
  return {
    object: group,
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}

// The plain forms. A look that gives no scenery, air or finale has none
const plainParts: Readonly<Partial<Record<PartName, Part>>> = { backdrop, light, ground }

export const scene: MakeDrawer<SceneDrawer> = (context) => {
  const { play, nodes, events, camera } = context
  const parts = new Group()
  context.scene.add(parts)

  // The sky: a ball about the camera, drawn before everything and behind it, in the look's background or the
  // plain sky's colour. How much of it shows follows the mass's sight
  const skyShows = uniform(1)
  const sky = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicNodeMaterial())
  sky.frustumCulled = false
  sky.renderOrder = -1e6
  sky.raycast = () => undefined
  context.scene.add(sky)

  const origin = new Vector3()
  const point = new Vector3()
  const size = new Vector2()

  let drawings: Drawing[] = []
  let plain: PartName[] = []
  let sun: Light | null = null
  let shape: StripShape | null = null
  let stand = false
  let cross: ReturnType<typeof createMark> | null = null

  function clear(): void {
    for (const drawing of drawings) {
      drawing.object.removeFromParent()
      drawing.dispose()
    }
    drawings = []
    plain = []
    sun = null
    context.scene.fogNode = null
    if (cross) disposeMark(cross)
    cross = null
  }

  // Builds a part in the look's form, or in the plain one where the look gives none, where the options ask for
  // the plain one, or where the look's could not be built
  function build(name: PartName, given: Part | undefined, look: LookContext): Drawing | null {
    if (given) {
      try {
        return given(look)
      } catch (error) {
        events.failed(name, error)
      }
    }
    plain.push(name)
    return plainParts[name]?.(look) ?? null
  }

  return {
    get sun() {
      return sun
    },
    take(taken) {
      clear()
      const look = context.look()
      shape = look.shape
      stand = look.level?.play.stand === true
      const variant = variantOf(taken.look, taken.variant)

      let fog: Node | null = null
      let background: Node | null = null
      for (const name of partNames) {
        // While a sequence is drawn there is no level, and only the backdrop and the light stand
        if (!look.level && name !== 'backdrop' && name !== 'light') continue
        const given = taken.options.without === name ? undefined : name === 'light' ? (variant?.light ?? taken.look?.light) : taken.look?.[name]
        const drawing = build(name, given, look)
        if (!drawing) continue
        drawings.push(drawing)
        parts.add(drawing.object)
        if (drawing.fog) fog = drawing.fog
        if (drawing.background) background = drawing.background
        if (drawing.sun) sun = drawing.sun
      }

      // The fog that keeps to sight, laid over the look's own: what stands further from the mass's centre than
      // its sight reaches is dark, whichever way along the strip it lies
      const centre = look.shape.placeNode(nodes.centre.x, nodes.centre.y, float(0))
      const under = fog
      context.scene.fogNode = Fn(() => {
        const seen = under ? colourOf(under) : output
        const dark = smoothstep(nodes.sight.mul(lit), nodes.sight, positionWorld.distance(centre))
        return vec4(mix(seen.rgb, vec3(0, 0, 0), dark), seen.a)
      })()

      const material = new MeshBasicNodeMaterial({ side: BackSide, depthTest: false, depthWrite: false, fog: false })
      // The ball turns with the view and does not move with it, and is set at the far end of the depth
      const turned = modelViewMatrix.mul(vec4(positionLocal, 0))
      const clipped = cameraProjectionMatrix.mul(vec4(turned.xyz, 1))
      material.vertexNode = vec4(clipped.xy, clipped.w, clipped.w)
      const above = colourOf(background ?? color(look.palette.sky)).context({ getUV: () => normalWorldGeometry })
      material.colorNode = mix(vec3(0, 0, 0), above.rgb, skyShows)
      sky.material.dispose()
      sky.material = material

      if (stand && taken.options.debug) {
        cross = createMark(crossColour, crossPixels, 'cross', 0)
        look.shape.place(0, 0, 0, cross.position)
        parts.add(cross)
      }
    },
    draw() {
      if (!shape) return
      const centre = play.centre
      // In a stand the parts go along the strip with the mass's centre as it is drawn, and never across it
      if (stand) shape.place(centre.lastS + (centre.s - centre.lastS) * play.alpha, 0, 0, parts.position).sub(shape.place(0, 0, 0, origin))
      else parts.position.set(0, 0, 0)
      skyShows.value = play.sight === Infinity ? 1 : smooth((play.sight - skyFrom) / (skyTo - skyFrom))
      for (let place = 0; place < drawings.length; place++) drawings[place].update?.()
    },
    count(out) {
      for (const name of plain) out.plain.push(name)
      out.sight = play.sight
      if (!shape || play.sight === Infinity) return
      // The row of the picture where sight ends ahead of the mass, on the line the mass's centre runs along
      const centre = play.centre
      shape.place(centre.lastS + (centre.s - centre.lastS) * play.alpha + play.sight, centre.lastX + (centre.x - centre.lastX) * play.alpha, 0, point)
      point.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
      const rows = context.renderer.getSize(size).y
      out.sightRow = Math.max(0, Math.min(rows, (1 - (point.y * 0.5 + 0.5)) * rows))
    },
    dispose() {
      clear()
      parts.removeFromParent()
      sky.removeFromParent()
      sky.geometry.dispose()
      sky.material.dispose()
      shape = null
    },
  }
}
