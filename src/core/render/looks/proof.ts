import { AdditiveBlending, BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OctahedronGeometry, PlaneGeometry, Vector3 } from 'three/webgpu'
import type { BufferGeometry, NodeMaterial } from 'three/webgpu'
import { Fn, color, float, instanceIndex, mix, normalLocal, normalWorldGeometry, positionGeometry, positionLocal, screenUV, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl'
import * as arcs from '../../canvas/effects/arcs.ts'
import * as drift from '../../canvas/effects/drift.ts'
import * as lattice from '../../canvas/effects/lattice.ts'
import * as layers from '../../canvas/effects/layers.ts'
import * as lights from '../../canvas/effects/lights.ts'
import * as links from '../../canvas/effects/links.ts'
import * as ribbons from '../../canvas/effects/ribbons.ts'
import * as trails from '../../canvas/effects/trails.ts'
import { hash, keys, part } from '../../canvas/hash.ts'
import type { GateState } from '../../rules/world.ts'
import type { CrowdSkin } from '../crowd/skin.ts'
import { restAt, stand, weigh } from '../kit/figure.ts'
import type { Figure } from '../kit/figure.ts'
import { piece } from '../kit/large.ts'
import { bob, chain, ranked, spin, sway, throb } from '../kit/motion.ts'
import { lay } from '../kit/scatter.ts'
import { conifer, join, moved, rock, tint } from '../kit/shapes.ts'
import { toneOf } from '../labels.ts'
import { defineLook } from '../look.ts'
import type { LookContext, Part, PipelineRecipe, Variant } from '../look.ts'
import type { PropSkin } from '../props/skin.ts'
import type { StripFrame } from '../strip/shape.ts'

// The proof look is the core's own: the look of the core's small game, which uses every maker of the drawing kit
// and every technique of the canvas kit, so that each is drawn, measured and compared on both backends at every
// release with no game on the page. It names nothing of a game and reads the run only through its view.
//
// Its parts ask for two tiles, by two names, and each of its four variants lays its own pair of techniques under
// those names: so a variant keeps to the two moving tiles a look may have and to its tier's bytes, and the four
// together lay all eight. The backdrop asks for the sky first, so the sky is the tier's first size and the floor
// its second.

// ───── The tiles ─────

// The two tiles of each variant. Each moves, so that at the phone tier each is baked, and each loops in the 256
// ticks a tile loops in unless it asks for more
const nightTiles = {
  // The kit's three stars, drifting down the sky, on nothing: the sky's own colour shows between them
  sky: drift.tile({ count: 40, size: 0.07, fall: 1, seed: 1 }),
  // Swirls at the technique's own fade, given no ground, so drawn as light and laid clear where it is black
  floor: trails.tile({ kind: 'swirl', colours: ['#6fd3ff', '#b08bff', '#ffffff'], seed: 2 }),
}
const duskTiles = {
  // Three ridges sliding at their own whole numbers of widths a loop, on the sky's colour
  sky: layers.tile({
    layers: [
      { colour: '#4a3f6b', height: 0.62, rough: 0.12, slide: 1 },
      { colour: '#6b4a6e', height: 0.45, rough: 0.1, slide: -2 },
      { colour: '#8a5a5f', height: 0.28, rough: 0.08, slide: 3 },
    ],
    seed: 3,
  }),
  // Walkers on a lattice, given no ground, so drawn as light
  floor: lattice.tile({ colours: ['#ffcf6b', '#ff8a5c'], seed: 4 }),
}
const auroraTiles = {
  // Ribbons of light across the sky, given no ground, so drawn as light
  sky: ribbons.tile({ colours: ['#5dffb0', '#4fd1ff', '#c07bff'], seed: 5 }),
  // Soft lights that wander over the ground's own colour
  floor: lights.tile({ under: 'ground', colours: ['#2f8f7a', '#3c6fa8', '#6a5aa8'], seed: 6 }),
}
const stormTiles = {
  // Arcs that branch, which flash by the technique's own arithmetic, kept under the limit on flashes, in colours
  // dim enough that a strike lights a share of the sky and never the whole picture
  sky: arcs.tile({ colours: ['#9fb2dc', '#5f74a8'], seed: 7 }),
  // A net of linked nodes over the ground's own colour
  floor: links.tile({ under: 'ground', colours: ['#7f93b8', '#c8d4ee'], seed: 8 }),
}

// ───── The crowds ─────

// The units: a capsule that sways and grows with its rank, posed between leaning one way squat and the other way
// tall. Its simpler shape, drawn in the middle band, is a gem of a few faces
const capsule = (): BufferGeometry => new CapsuleGeometry(0.17, 0.28, 4, 10).translate(0, 0.32, 0)
const units: CrowdSkin = {
  near: (context) => ({ geometry: capsule(), material: new MeshStandardNodeMaterial({ color: context.palette.unit, roughness: 0.45, metalness: 0.1 }) }),
  middle: (context) => ({ geometry: new OctahedronGeometry(0.24, 0).translate(0, 0.26, 0), material: new MeshStandardNodeMaterial({ color: context.palette.unit, roughness: 0.6, flatShading: true }) }),
  motion: chain(ranked(0.4), sway(0.1, 1.5)),
  poses() {
    const rest = capsule()
    const made = [
      moved(rest, (at) => {
        at.x += at.y * 0.5
        at.y *= 0.78
      }),
      moved(rest, (at) => {
        at.x -= at.y * 0.5
        at.y *= 1.25
      }),
    ]
    rest.dispose()
    return made
  },
}

// The pickups: a gem that turns, hops and swells, and glows on a beat of its own
const pickups: CrowdSkin = {
  near: (context, instance) => {
    const material = new MeshStandardNodeMaterial({ color: context.palette.pickup, roughness: 0.3, flatShading: true })
    material.emissiveNode = color(context.palette.pickup).mul(sin(context.nodes.time.mul(4).add(instance.phase.mul(Math.PI * 2))).mul(0.3).add(0.7))
    return { geometry: new OctahedronGeometry(0.26, 0).translate(0, 0.45, 0), material }
  },
  motion: chain(spin(0.6), bob(0.25, 1.2), throb(0.12, 2)),
}

// ───── The gates ─────

// How tall a gate stands, and how thick its posts are
const gateHeight = 2.6
const postWidth = 0.14

// A gate is two posts and a pane between them that shimmers, the pane in the colour of what its label says of
// the count, greyed while it is sealed and gone once the gate is taken
const gates: PropSkin<GateState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const group = new Group()
  const postShape = new BoxGeometry(postWidth, gateHeight, postWidth).translate(0, gateHeight / 2, 0)
  const postMaterial = new MeshStandardNodeMaterial({ color: context.palette.gate, roughness: 0.5, metalness: 0.3 })
  const posts = new InstancedMesh(postShape, postMaterial, room * 2)
  const paneShape = new PlaneGeometry(1, 1).translate(0, 0.5, 0)
  const paneMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  paneMaterial.opacityNode = sin(context.nodes.time.mul(3).add(positionGeometry.y.mul(5))).mul(0.12).add(0.42)
  const panes = new InstancedMesh(paneShape, paneMaterial, room)
  for (const mesh of [posts, panes]) {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    group.add(mesh)
  }

  const tones = { plain: new Color(context.palette.gate), gain: new Color(context.palette.gain), loss: new Color(context.palette.loss) }
  const sealed = new Color(context.palette.remnant)
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  const gone = new Matrix4().makeScale(0, 0, 0)
  const level = context.level?.play.gates
  // What was last written of each gate, so that one that has not changed is not sent again
  const written = new Float32Array(room * 3).fill(Number.NaN)

  return {
    object: group,
    set(index, gate) {
      const flags = (gate.taken ? 1 : 0) + (gate.sealed ? 2 : 0)
      if (written[index * 3] === gate.s && written[index * 3 + 1] === gate.x && written[index * 3 + 2] === flags) return
      written[index * 3] = gate.s
      written[index * 3 + 1] = gate.x
      written[index * 3 + 2] = flags
      const width = level?.[index]?.width ?? 1
      for (let side = 0; side < 2; side++) {
        context.shape.frame(gate.s, gate.x + (side === 0 ? -1 : 1) * (width / 2), frame)
        posts.setMatrixAt(index * 2 + side, matrix.makeBasis(frame.across, frame.up, frame.along.negate()).setPosition(frame.origin))
      }
      if (gate.taken) panes.setMatrixAt(index, gone)
      else {
        context.shape.frame(gate.s, gate.x, frame)
        panes.setMatrixAt(index, matrix.makeBasis(frame.across.multiplyScalar(width), frame.up.multiplyScalar(gateHeight), frame.along.negate()).setPosition(frame.origin))
      }
      panes.setColorAt(index, gate.sealed ? sealed : tones[toneOf(gate.label)])
      posts.instanceMatrix.needsUpdate = true
      panes.instanceMatrix.needsUpdate = true
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true
    },
    show(count) {
      posts.count = count * 2
      panes.count = count
    },
    dispose() {
      postShape.dispose()
      postMaterial.dispose()
      paneShape.dispose()
      paneMaterial.dispose()
      posts.dispose()
      panes.dispose()
    },
  }
}

// ───── The parts ─────

// The sky: the backdrop's colour, deeper overhead and paler in a band at the horizon, with the sky's tile laid
// on a plane above, read through the direction looked in so that it meets no seam. The plane is held off the eye
// by a little, so that the tile still shows at the horizon and below it, past the field's edge, which is as much
// of the backdrop as the rig sees
const backdrop: Part = (context) => {
  const look = normalWorldGeometry
  const tile = context.tiles.node('sky', vec2(look.x, look.z).div(look.y.add(0.45)).mul(0.22))
  const sky = color(context.palette.sky)
  const below = mix(color(context.palette.ground), sky, smoothstep(-0.2, 0, look.y))
  const band = mix(sky.mul(1.9).add(vec3(0.04, 0.03, 0.05)), sky, smoothstep(0, 0.22, look.y))
  const base = mix(below, mix(band, sky.mul(0.55), smoothstep(0.22, 0.9, look.y)), smoothstep(-0.02, 0, look.y))
  const laid = tile.a.mul(smoothstep(-0.32, -0.22, look.y))
  return { object: new Group(), background: vec4(mix(base, tile.rgb, laid), 1), dispose() {} }
}

// The light: the sky's own, and a sun low and to the left, which the look names, so that the shadows fall long
// across the strip
const light: Part = () => {
  const group = new Group()
  const sky = new HemisphereLight('#dfe6ff', '#2a2f3d', 1.2)
  const sun = new DirectionalLight('#fff1dc', 2.6)
  sun.position.set(-14, 12, 6)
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

// How far the field reaches to either side of the strip's centre, and how high it lies, a little under the slab's
// top; how long a piece of it is along the strip; and how many strip units one floor tile spans
const fieldReach = 70
const fieldHeight = -0.3
const pieceLength = 4
const floorSpan = 14

// Lays a shape along the strip in the vertex stage, as the plain ground does: its own z runs from a half, at the
// stretch's start, to minus a half at its end, its x is a place across the strip and its y a height off it
function along(material: NodeMaterial, context: LookContext, from: number, to: number): void {
  material.positionNode = Fn(() => {
    const frame = context.shape.frameNode(mix(float(from), float(to), positionGeometry.z.negate().add(0.5)), positionGeometry.x)
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y))
  })()
}

// The ground: the strip as a slab between two kerbs, and a field to either side of it with the floor's tile laid
// over the ground's colour, a tile every so many units, all of it following the strip as it bends and leans
const ground: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const { width, length } = play.strip
  const from = play.stand ? -length : -30
  const to = length + 60
  const pieces = Math.max(1, Math.ceil((to - from) / pieceLength))

  const slab = new Mesh(new BoxGeometry(width, 0.5, 1, 1, 1, pieces).translate(0, -0.25, 0), new MeshStandardNodeMaterial({ color: context.palette.strip, roughness: 0.85 }))
  const kerbs = [-1, 1].map((side) => new Mesh(new BoxGeometry(0.24, 0.6, 1, 1, 1, pieces).translate(side * (width / 2 + 0.12), 0.05, 0), new MeshStandardNodeMaterial({ color: context.palette.wall, roughness: 0.6, metalness: 0.2 })))

  // The field lies a little under the slab's top, across the whole reach and the strip's whole length
  const field = new Mesh(new PlaneGeometry(fieldReach * 2, 1, 24, pieces).rotateX(-Math.PI / 2).translate(0, fieldHeight, 0), new MeshStandardNodeMaterial({ roughness: 0.95 }))
  const s = mix(float(from), float(to), positionGeometry.z.negate().add(0.5))
  const tile = context.tiles.node('floor', vec2(positionGeometry.x, s).div(floorSpan))
  // Darker the further from the strip, so that the strip reads first
  const edge = smoothstep(width, fieldReach, positionGeometry.x.abs()).mul(0.45).oneMinus()
  field.material.colorNode = mix(color(context.palette.ground), tile.rgb, tile.a).mul(edge)

  const meshes = [slab, ...kerbs, field]
  for (const mesh of meshes) {
    along(mesh.material, context, from, to)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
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

// A figure of eleven bones that strides: its legs and arms swing against one another and it rises at each step
const strider: Figure = {
  bones: [
    { name: 'hips', at: [0, 0.34, 0] },
    { name: 'chest', parent: 'hips', at: [0, 0.2, 0] },
    { name: 'head', parent: 'chest', at: [0, 0.16, 0] },
    { name: 'armL', parent: 'chest', at: [-0.17, 0.08, 0] },
    { name: 'handL', parent: 'armL', at: [0, -0.28, 0] },
    { name: 'armR', parent: 'chest', at: [0.17, 0.08, 0] },
    { name: 'handR', parent: 'armR', at: [0, -0.28, 0] },
    { name: 'legL', parent: 'hips', at: [-0.07, 0, 0] },
    { name: 'footL', parent: 'legL', at: [0, -0.33, 0] },
    { name: 'legR', parent: 'hips', at: [0.07, 0, 0] },
    { name: 'footR', parent: 'legR', at: [0, -0.33, 0] },
  ],
  clips: {
    stride: {
      seconds: 1.2,
      tracks: {
        legL: [{ at: 0, turn: [0.7, 0, 0] }, { at: 0.5, turn: [-0.7, 0, 0] }],
        legR: [{ at: 0, turn: [-0.7, 0, 0] }, { at: 0.5, turn: [0.7, 0, 0] }],
        armL: [{ at: 0, turn: [-0.9, 0, 0.2] }, { at: 0.5, turn: [0.9, 0, 0.2] }],
        armR: [{ at: 0, turn: [0.9, 0, -0.2] }, { at: 0.5, turn: [-0.9, 0, -0.2] }],
        hips: [{ at: 0, move: [0, 0, 0] }, { at: 0.25, move: [0, 0.05, 0] }, { at: 0.5, move: [0, 0, 0] }, { at: 0.75, move: [0, 0.05, 0] }],
      },
    },
  },
}

// The strider's shape: boxes cut along their length so that they bend, with its head set where the figure's head
// bone rests
const striderShape = (): BufferGeometry => {
  const head = restAt(strider, 'head', new Vector3())
  return weigh(
    join([
      tint(new BoxGeometry(0.26, 0.3, 0.14, 1, 2, 1).translate(0, 0.49, 0), '#d6b35a'),
      tint(new IcosahedronGeometry(0.1, 1).translate(head.x, head.y + 0.04, head.z), '#f0dca0'),
      tint(new BoxGeometry(0.07, 0.3, 0.08, 1, 3, 1).translate(-0.17, 0.47, 0), '#b8923f'),
      tint(new BoxGeometry(0.07, 0.3, 0.08, 1, 3, 1).translate(0.17, 0.47, 0), '#b8923f'),
      tint(new BoxGeometry(0.09, 0.34, 0.1, 1, 3, 1).translate(-0.07, 0.17, 0), '#8f6f33'),
      tint(new BoxGeometry(0.09, 0.34, 0.1, 1, 3, 1).translate(0.07, 0.17, 0), '#8f6f33'),
    ]),
    strider,
    8,
  )
}

// Where the large piece stands along the strip, and from how far off it is drawn in its simpler form
const pieceAt = 70
const pieceFar = 60

// Beside the strip: a wood of two trees and a boulder, as one scatter of several shapes; stones along the verges,
// as a scatter of one; a spire of rock with a lamp at its top, the look's one large piece, whose simpler form is
// a low block; and a giant strider by the start, playing its clip on the game's own time. The scattered things and
// the giant stand on the field, under the slab's top, and the spire's rock reaches down into it
const scenery: Part = (context) => {
  const group = new Group()
  const strip = context.level?.play.strip
  const length = strip?.length ?? 100
  const half = (strip?.width ?? 8) / 2
  const shaded = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })

  const wood = lay(context, {
    shapes: [conifer({ boughs: '#2c5e4a' }), conifer({ height: 7.5, width: 2.6, tiers: 4, boughs: '#3b6e3a' }), rock({ size: 1.8, seed: 3, colour: '#6f6a78' })],
    material: shaded(),
    count: 220,
    place(index, out) {
      const drawn = hash(index, keys[2])
      out.s = -20 + hash(index) * (length + 60)
      out.x = (index % 2 ? 1 : -1) * (half + 10 + part(drawn, 0) * 38)
      out.height = fieldHeight
      out.turn = part(drawn, 1) * Math.PI * 2
      out.scale = 0.7 + part(drawn, 2) * 0.7
      out.shape = Math.floor(part(drawn, 3) * 3)
    },
  })
  const stones = lay(context, {
    shapes: [rock({ size: 0.5, detail: 0, seed: 9, colour: '#9c98a6' })],
    material: shaded(),
    count: 150,
    place(index, out) {
      out.s = hash(index, keys[3]) * length
      out.x = (index % 2 ? 1 : -1) * (half + 0.9 + hash(index, keys[4]) * 1.2)
      out.height = fieldHeight
      out.turn = index
      out.scale = 0.6 + hash(index, keys[5]) * 0.8
    },
  })

  // The spire's lamp glows, so that its glow is seen to fade with sight as everything emitted does
  const lamp = new MeshStandardNodeMaterial({ color: '#ffe3a0', roughness: 0.4 })
  lamp.emissiveNode = color('#ffc867').mul(sin(context.nodes.time.mul(2)).mul(0.25).add(1.1))
  const spire = piece(context, {
    levels: [
      { object: new Group().add(new Mesh(join([rock({ size: 6, squat: 2.6, detail: 3, seed: 1, colour: '#857a8c' }), tint(new CylinderGeometry(0.25, 0.4, 3, 8).translate(0, 13.5, 0), '#5a5160')]), shaded()), new Mesh(new IcosahedronGeometry(0.7, 2).translate(0, 15.5, 0), lamp)), from: 0 },
      { object: new Mesh(rock({ size: 6, squat: 1.2, detail: 0, seed: 1, colour: '#857a8c' }), shaded()), from: pieceFar },
    ],
    s: pieceAt,
    x: half + 8,
    turn: 0.4,
  })

  const giant = stand(striderShape(), new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7 }), strider)
  giant.mesh.scale.setScalar(6)
  context.shape.place(18, -half - 7, fieldHeight, giant.mesh.position)
  giant.mesh.castShadow = true
  giant.mesh.frustumCulled = false

  const drawings = [wood, stones, spire]
  for (const one of drawings) one.object.traverse((object) => (object.castShadow = true))
  group.add(...drawings.map((one) => one.object), giant.mesh)
  return {
    object: group,
    update() {
      giant.pose(context.play.time)
    },
    dispose() {
      for (const one of drawings) one.dispose()
      giant.dispose()
      giant.mesh.geometry.dispose()
      giant.mesh.material.dispose()
    },
  }
}

// How far apart the lanterns hang along the strip, and how high
const lanternEvery = 22
const lanternHeight = 4.5

// The air: lanterns that hang over either verge all along the strip and bob, each on its own beat, glowing
const air: Part = (context) => {
  const length = context.level?.play.strip.length ?? 100
  const half = (context.level?.play.strip.width ?? 8) / 2
  const count = Math.max(1, Math.floor(length / lanternEvery)) * 2
  const shape = new IcosahedronGeometry(0.32, 1)
  const material = new MeshStandardNodeMaterial({ color: '#fff4d6', roughness: 0.3 })
  const beat = float(instanceIndex).mul(1.7)
  material.positionNode = positionLocal.add(vec3(0, sin(context.nodes.time.mul(1.3).add(beat)).mul(0.35), 0))
  material.emissiveNode = color(context.palette.pickup).mul(sin(context.nodes.time.mul(2.1).add(beat)).mul(0.3).add(0.9))
  const mesh = new InstancedMesh(shape, material, count)
  const at = new Vector3()
  const matrix = new Matrix4()
  for (let index = 0; index < count; index++) {
    context.shape.place((Math.floor(index / 2) + 0.5) * lanternEvery, (index % 2 ? 1 : -1) * (half + 1.6), lanternHeight, at)
    mesh.setMatrixAt(index, matrix.makeTranslation(at.x, at.y, at.z))
  }
  mesh.computeBoundingSphere()
  mesh.raycast = () => undefined
  return {
    object: mesh,
    dispose() {
      shape.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// The finale: once the count reaches critical mass, a ring of light rises about the mass and goes with it
const finale: Part = (context) => {
  const critical = context.level?.play.stars[1] ?? Number.POSITIVE_INFINITY
  const shape = new CylinderGeometry(5, 5, 10, 48, 1, true).translate(0, 5, 0)
  const material = new MeshStandardNodeMaterial({ color: '#000000', transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })
  const bands = sin(positionLocal.y.mul(1.6).sub(context.nodes.time.mul(4))).mul(0.35).add(0.65)
  // Whole at its foot and gone at its top. A smoothstep's edges go in rising order, since GLSL leaves it undefined
  // otherwise
  const fades = smoothstep(0, 10, positionLocal.y).oneMinus()
  material.emissiveNode = color(context.palette.gain).mul(bands).mul(fades)
  material.opacityNode = bands.mul(fades).mul(0.7)
  const ring = new Mesh(shape, material)
  ring.frustumCulled = false
  ring.visible = false
  ring.raycast = () => undefined
  const centre = context.play.centre
  return {
    object: ring,
    update() {
      ring.visible = context.play.count >= critical
      if (!ring.visible) return
      const alpha = context.play.alpha
      context.shape.place(centre.lastS + (centre.s - centre.lastS) * alpha, centre.lastX + (centre.x - centre.lastX) * alpha, 0, ring.position)
    },
    dispose() {
      shape.dispose()
      material.dispose()
    },
  }
}

// ───── Over the whole picture ─────

// A grade: the corners drawn darker and the colour a touch warmer, by factors that are never over one, and the
// whole picture brightened only by the flash the rule allows. So nothing that is dark is lit by it
const pipeline: PipelineRecipe = {
  grade(context, _pass, before) {
    const off = screenUV.sub(0.5)
    const corners = float(1).sub(off.dot(off).mul(1.1)).clamp(0, 1)
    const flash = context.nodes.flash.mul(0.8).add(1)
    return vec4(before.rgb.mul(vec3(1, 0.97, 0.91)).mul(corners).mul(flash), before.a)
  },
}

// ───── The variants ─────

// Each lays its own pair of tiles under the two names, in colours of its own. The first is the one recommended
const variants: readonly Variant[] = [
  { id: 'night', palette: { sky: '#101a3a', ground: '#1d2436', strip: '#9aa3b8', unit: '#55d6ff' }, tiles: nightTiles },
  { id: 'dusk', palette: { sky: '#3a2a4e', ground: '#2c2630', strip: '#c4b4a4', unit: '#ffb35c' }, tiles: duskTiles },
  { id: 'aurora', palette: { sky: '#0a1f24', ground: '#16302c', strip: '#a9c4bc', unit: '#8affc8' }, tiles: auroraTiles },
  { id: 'storm', palette: { sky: '#1a1d26', ground: '#22262e', strip: '#b0b4bc', unit: '#c8d4ff' }, tiles: stormTiles },
]

export default defineLook({
  id: 'proof',
  palette: { pickup: '#ffd75e', gate: '#c9d3ea', wall: '#5d6478', text: '#fff8e8', gain: '#6dffa8', loss: '#ff6f78' },
  strip: {
    kind: 'banked',
    bends: [
      { at: 30, length: 90, turn: 0.6 },
      { at: 150, length: 120, turn: -0.9, rise: 6 },
      { at: 300, length: 110, turn: 0.7, rise: -4 },
      { at: 420, length: 70, turn: -0.4 },
    ],
    lean: 8,
  },
  skins: {
    units,
    pickups,
    gates,
    labels: { font: '700 Georgia, serif', size: 1.2, colours: { plain: '#fff8e8' } },
    sparks: {
      gate: { shape: 'ring', count: 24, life: 0.7, size: 2.6, colours: ['#ffffff', '#6dffa8', '#2a6b52'] },
      pickup: { shape: 'burst', count: 14, life: 0.6, size: 1.4, colours: ['#ffffff', '#ffd75e', '#ff9a3c'] },
    },
  },
  backdrop,
  light,
  ground,
  scenery,
  air,
  finale,
  tiles: nightTiles,
  pipeline,
  flash: { gate: { seconds: 0.35, strength: 0.4, full: true }, critical: { seconds: 1, strength: 1, full: true } },
  variants,
})
