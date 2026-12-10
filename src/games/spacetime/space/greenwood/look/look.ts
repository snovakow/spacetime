import { TreeGenerator } from 'three/addons/generators/TreeGenerator.js'
import { godrays } from 'three/addons/tsl/display/GodraysNode.js'
import { Fn, atan, cameraPosition, color, float, hash as hashOf, instanceIndex, max, mix, mx_noise_float, normalLocal, normalWorldGeometry, output, positionGeometry, positionLocal, positionView, positionWorld, screenUV, sin, smoothstep, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OctahedronGeometry, PlaneGeometry, SphereGeometry, SplitNode, TextureNode, Vector3 } from 'three/webgpu'
import type { Node, NodeMaterial } from 'three/webgpu'
import type { BlockerState, BossState, GateState, SetPieceState, WallState } from '../../../../../core/index.ts'
import { defineLook, figure, hash, large, motion, scatter, shapes } from '../../../../../core/kit.ts'
import type { CrowdSkin, Drawing, Figure, LookContext, Palette, Part, PipelineRecipe, PropSkin, StripFrame, Variant } from '../../../../../core/kit.ts'
import { tiles } from './tiles.ts'

export { sound } from './sound.ts'

// Greenwood's look: dawn on a road cut along a valley's side. The hillside climbs on the left under conifers,
// old giants among them; on the right the ground falls away into the valley's mist, with the ridges across it
// sliding by one behind another and the sun low over them, ahead and to the right, so that the trees of the
// shoulder throw long shadows over the road and the light comes through them in shafts. Low fog drifts over
// the road. At the valley's head an army is camped in the fog, its fires glowing, and beside the road there a
// giant tree leans out over the way back, held by one rope.
//
// The rig looks down on the road, so little of what stands over a walker's head is in the picture: the sky is
// a band along its top, and the ridges are drawn where the ground falls away below the road, which is where the
// rig sees them.

// ───── The valley's shape ─────

const turnWhole = Math.PI * 2
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))

// How far the ground lies under the road's top where it is level with it; how wide the level verge is on the
// hillside, and the shoulder on the valley's side; and where the shoulder widens into the shelf the camp stands
// on, at the valley's head
const sunk = -0.3
const verge = 1.4
const shoulder = 5.5
const shelf = { from: 425, to: 470, width: 34 }
// How far the ground is laid to either side of the road: up the hillside, and down into the mist
const reach = { up: 110, down: 72 }
// How far before the strip's start and past its end the valley is laid
const lead = 40
const tail = 70

// A value from 0 up to 1 that changes smoothly from place to place, from the kit's hash of the corners of a
// grid: the valley's rolls come from it, the same wherever they are asked for
const corner = (i: number, j: number): number => hash.hash(i * 157 + j * 4099, hash.keys[3])
function rolling(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = smooth(x - i)
  const v = smooth(y - j)
  const a = corner(i, j)
  const b = corner(i + 1, j)
  const c = corner(i, j + 1)
  const d = corner(i + 1, j + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

// How high the ground lies off the strip's own surface at a place beside it: level by the road, climbing ever
// more steeply up the hillside on the left, and on the right falling away past the shoulder, which is wide
// where the camp stands. Everything that stands on the ground asks this, so nothing floats or sinks
function groundAt(s: number, x: number, half: number): number {
  const rolls = (rolling(s * 0.045, x * 0.045) - 0.5) * 2 + (rolling(s * 0.13 + 40, x * 0.13) - 0.5)
  if (x < 0) {
    const off = Math.max(0, -x - half - verge)
    return sunk + 0.14 * off + 0.0026 * off * off + rolls * Math.min(1, off / 12) * 1.6
  }
  const level = shoulder + (shelf.width - shoulder) * smooth((s - shelf.from) / (shelf.to - shelf.from))
  const off = Math.max(0, x - half - level)
  return sunk - Math.min(36, 0.3 * off + 0.012 * off * off) + rolls * Math.min(1, off / 10) * 1.2
}

// ───── Light and haze ─────

// The way to the sun: low, ahead of the rig and to its right, over the ridges across the valley
const sunward = new Vector3(0.42, 0.26, -1).normalize()

// How far off the sun stands. It is past the far end of the road, so that the whole road lies before it: the
// shafts are marched through the sun's own view of the scene, which must have all of it in front
const sunAway = 1500

// A colour of the look's own by its name, for the names the look adds to the palette
const named = (context: LookContext, name: string): string => context.palette[name] ?? '#ff00ff'

// The colour of the haze in a direction looked in: the mist's own, warmed towards the sun. The fog and the
// backdrop both take it, so that the ground sinks into the mist with no edge where it ends
function haze(context: LookContext, direction: Node<'vec3'>): Node<'vec3'> {
  const towards = max(direction.dot(vec3(sunward.x, sunward.y, sunward.z)), 0)
  return mix(color(named(context, 'mist')), color(named(context, 'sunGlow')), towards.pow(5).mul(0.55))
}

// The sky, and the ridges across the valley. The sky is paler and warmer towards the horizon and glows about
// the sun. The ridges' tile is laid round the horizon by the direction looked in, reaching from well under the
// horizontal to a little over it, since the rig looks down from the road into the valley; under their foot is
// the mist that fills it
const ridgeSpan = { low: -0.27, high: 0.035, repeats: 12 }
const backdrop: Part = (context) => {
  const look = normalWorldGeometry
  const around = atan(look.x, look.z.negate()).div(turnWhole).mul(ridgeSpan.repeats)
  const up = look.y.sub(ridgeSpan.low).div(ridgeSpan.high - ridgeSpan.low)
  const tile = context.tiles.node('ridges', vec2(around, up))
  const laid = tile.a.mul(smoothstep(0, 0.03, up)).mul(smoothstep(0.97, 1, up).oneMinus())

  const towards = max(look.dot(vec3(sunward.x, sunward.y, sunward.z)), 0)
  const sky = mix(color(named(context, 'skyLow')), color(named(context, 'skyHigh')), smoothstep(-0.03, 0.45, look.y))
  const lit = sky.add(color(named(context, 'sunGlow')).mul(towards.pow(8).mul(0.5).add(towards.pow(90).mul(1.4))))
  const mist = haze(context, look)
  // The further ridges are the hazier, as each stands in more of the valley's air
  const ridged = mix(lit, mix(tile.rgb, mist, 0.28), laid)
  const filled = smoothstep(ridgeSpan.low + 0.02, ridgeSpan.low + 0.12, look.y).oneMinus()
  return { object: new Group(), background: vec4(mix(ridged, mist, filled), 1), dispose() {} }
}

// The light: the sky's own, cool from above and green from the ground, and the low sun, warm, which the look
// names, so that the shadows fall long across the road and the shafts are cut from it
const light: Part = (context) => {
  const group = new Group()
  const sky = new HemisphereLight(named(context, 'skylight'), named(context, 'groundlight'), 1.8)
  const sun = new DirectionalLight(named(context, 'sunlight'), 3.1)
  sun.position.copy(sunward).multiplyScalar(sunAway)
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

// ───── Wood ─────

// Wood, as the example of it is made: growth rings about the piece's own upright, bent by noise, under a grain
// stretched along it. On a trunk's side the grain shows as bark's furrows, and on a cut end the rings show. It
// is read at the shape's own place, so a log keeps its wood wherever it is laid
function wood(pale: string, dark: string, rings = 9): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.92 })
  const at = positionGeometry
  const bent = mx_noise_float(at.mul(vec3(1.6, 0.3, 1.6)))
  const ring = sin(vec2(at.x, at.z).length().mul(rings).add(bent.mul(4))).mul(0.5).add(0.5)
  const grain = mx_noise_float(at.mul(vec3(11, 0.7, 11))).mul(0.5).add(0.5)
  material.colorNode = mix(color(dark), color(pale), ring.mul(0.45).add(grain.mul(0.55)))
  return material
}

// How close the rings lie in a cut log, a post or a stake. Every such piece has the same, so that their wood is
// one program
const logRings = 26

// What is scattered and joined is painted a vertex at a time, under one material
const painted = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })

// ───── The ground ─────

// How long a piece of the road is along the strip, so that it follows the strip as it bends
const pieceLength = 4
// Where the ground's rows of vertices stand across the valley, as lengths from the road's edge: close together
// by the road and wider apart further off
const rows = [0, 0.7, 1.4, 2.6, 4, 5.5, 7.5, 10, 13, 17, 22, 28, 36, 46, 58, 72, 90, 110]

// Lays a shape along the strip in the vertex stage: its own z runs from a half, at the stretch's start, to
// minus a half at its end, its x is a place across the strip and its y a height off it
function along(material: NodeMaterial, context: LookContext, from: number, to: number): void {
  material.positionNode = Fn(() => {
    const frame = context.shape.frameNode(mix(float(from), float(to), positionGeometry.z.negate().add(0.5)), positionGeometry.x)
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y))
  })()
}

// The valley's ground as one sheet, its vertices at places on the strip: x across it, y the ground's height
// there and z the place along it, counted backwards so that the sheet faces up. Each vertex is painted by where
// it lies: earth by the road, moss and needles up the hillside, grass down the valley's side
function valley(context: LookContext, length: number, half: number): BufferGeometry {
  const across: number[] = []
  for (let row = rows.length - 1; row >= 0; row--) if (rows[row] <= reach.up) across.push(-half - rows[row])
  for (const off of rows) if (off <= reach.down) across.push(half + off)
  const stations = Math.ceil((length + lead + tail) / pieceLength) + 1
  const positions = new Float32Array(stations * across.length * 3)
  const colours = new Float32Array(stations * across.length * 3)
  const earth = new Color(context.palette.ground)
  const moss = new Color(named(context, 'moss'))
  const grass = new Color(named(context, 'grass'))
  const one = new Color()
  for (let station = 0; station < stations; station++) {
    const s = -lead + station * pieceLength
    for (let column = 0; column < across.length; column++) {
      const x = across[column]
      const at = (station * across.length + column) * 3
      positions[at] = x
      positions[at + 1] = groundAt(s, x, half)
      positions[at + 2] = -s
      const off = Math.abs(x) - half
      const patch = rolling(s * 0.21 + 9, x * 0.21)
      one.copy(earth).lerp(x < 0 ? moss : grass, smooth((off - 0.6) / 5) * (0.55 + 0.45 * patch))
      one.multiplyScalar(0.82 + 0.3 * rolling(s * 0.6, x * 0.6 + 17))
      one.toArray(colours, at)
    }
  }
  const corners: number[] = []
  for (let station = 0; station < stations - 1; station++) {
    for (let column = 0; column < across.length - 1; column++) {
      // The road itself lies between the two middle columns, and the slab is laid there
      if (across[column] < 0 && across[column + 1] > 0) continue
      const a = station * across.length + column
      const b = a + 1
      const c = a + across.length
      const d = c + 1
      corners.push(a, b, c, b, d, c)
    }
  }
  const sheet = new BufferGeometry()
  sheet.setAttribute('position', new BufferAttribute(positions, 3))
  sheet.setAttribute('color', new BufferAttribute(colours, 3))
  sheet.setIndex(corners)
  sheet.computeVertexNormals()
  return sheet
}

// The ground: the road as a slab of trodden earth with two ruts worn into it, between kerbs of laid logs, and
// the valley to either side of it, all of it following the strip as it bends and leans
const ground: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const { width, length } = play.strip
  const half = width / 2
  const from = -lead
  const to = length + tail
  const pieces = Math.max(1, Math.ceil((to - from) / pieceLength))

  const road = new MeshStandardNodeMaterial({ roughness: 0.95 })
  const rut = smoothstep(0.2, 0.5, positionGeometry.x.abs().sub(1.25).abs()).oneMinus()
  const trodden = mx_noise_float(vec3(positionGeometry.x.mul(1.7), 0, positionGeometry.z.mul(pieces * pieceLength * 0.35))).mul(0.08).add(0.96)
  road.colorNode = mix(color(context.palette.strip), color(named(context, 'rut')), rut.mul(0.55)).mul(trodden)
  const slab = new Mesh(new BoxGeometry(width, 0.5, 1, 8, 1, pieces).translate(0, -0.25, 0), road)
  const kerbs = [-1, 1].map((side) => new Mesh(new BoxGeometry(0.3, 0.42, 1, 1, 1, pieces).translate(side * (half + 0.15), -0.02, 0), new MeshStandardNodeMaterial({ color: context.palette.wall, roughness: 0.9 })))
  for (const mesh of [slab, ...kerbs]) along(mesh.material, context, from, to)

  // The valley's sheet holds its own places along the strip, so it is laid by them as they are
  const sides = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })
  sides.positionNode = Fn(() => {
    const frame = context.shape.frameNode(positionGeometry.z.negate(), positionGeometry.x)
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y))
  })()
  const sheet = new Mesh(valley(context, length, half), sides)

  const meshes = [slab, ...kerbs, sheet]
  for (const mesh of meshes) {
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

// ───── Trees ─────

// A giant conifer: its bole and limbs grown by three's own tree generator, which gives branches alone, and its
// boughs as cones hung down the upper trunk, each a little off the line of the one below. A simpler form of the
// same tree is a pole under three cones
interface Giant {
  readonly bole: BufferGeometry
  readonly boughs: BufferGeometry
}
function giant(context: LookContext, height: number, seed: number): Giant {
  const grown = new TreeGenerator()
    .setSeed(seed)
    .setLevels(3)
    .setTrunkLength(height)
    .setTrunkRadius(height * 0.034)
    .setChildren([9, 4])
    .setBranchAngle([80, 52])
    .setLengthRatio(0.2)
    .setTrunkClear(0.36)
    .setUpPull(0.04)
    .setDroop(0.1)
    .setRadialSegments(7)
    .setSectionLength(height / 9)
    .build()
  const bole = grown.geometry
  if (!Array.isArray(grown.material)) grown.material.dispose()

  const cones: BufferGeometry[] = []
  const tiers = 6
  for (let tier = 0; tier < tiers; tier++) {
    const share = tier / (tiers - 1)
    const foot = height * (0.4 + 0.5 * share)
    const tall = height * 0.22
    const wide = height * (0.15 - 0.09 * share)
    const drawn = hash.hash(seed * 31 + tier, hash.keys[4])
    cones.push(shapes.tint(new ConeGeometry(wide, tall, 8).translate((hash.part(drawn, 0) - 0.5) * wide * 0.3, foot + tall / 2, (hash.part(drawn, 1) - 0.5) * wide * 0.3), named(context, tier % 2 ? 'needles' : 'needlesDark')))
  }
  const boughs = shapes.join(cones)
  boughs.deleteAttribute('uv')
  return { bole, boughs }
}
function giantFar(context: LookContext, height: number): BufferGeometry {
  const far = shapes.join([
    shapes.tint(new CylinderGeometry(height * 0.018, height * 0.034, height * 0.6, 5).translate(0, height * 0.3, 0), named(context, 'bark')),
    shapes.tint(new ConeGeometry(height * 0.15, height * 0.34, 6).translate(0, height * 0.55, 0), named(context, 'needlesDark')),
    shapes.tint(new ConeGeometry(height * 0.11, height * 0.3, 6).translate(0, height * 0.75, 0), named(context, 'needles')),
    shapes.tint(new ConeGeometry(height * 0.07, height * 0.26, 6).translate(0, height * 0.9, 0), named(context, 'needlesDark')),
  ])
  far.deleteAttribute('uv')
  return far
}

// Where the old giants stand along the road, each off the road's edge by its second number, to the left where
// that is under nought, and how tall; and from how far off one is drawn in its simpler form
const giants: readonly (readonly [s: number, off: number, height: number])[] = [
  [36, -5.5, 26],
  [112, -8, 31],
  [196, 3.4, 22],
  [246, -6, 29],
  [322, -9, 33],
  [458, -11, 30],
  [528, 9, 24],
]
const giantFarFrom = 85

// How many trees stand on the hillside and how many down the valley's side, at the full tier, and how many
// stretches of the road each is cut into, so that a stretch out of the picture is not drawn
const forest = { up: 15000, down: 7500, stretches: 10 }
// The share of the valley's side's trees that stand on the road's own shoulder
const shoulderShare = 0.016

// Beside the road: the forest, as stretches of scattered conifers; boulders on the hillside; the old giants,
// the look's large pieces; and the camp at the valley's head, its tents and its fires
const scenery: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const { width, length } = play.strip
  const half = width / 2
  const from = -lead
  const whole = length + lead + tail
  const drawings: Drawing[] = []

  // The forest. A tree's place comes from a hash of its own number and its stretch's, the same whenever it is
  // asked for. Trees stand thickest near the road and thin out away from it, and each is shaded a little apart
  // from its neighbours
  for (let stretch = 0; stretch < forest.stretches; stretch++) {
    for (const side of [-1, 1]) {
      // Every stretch's material is the same in its nodes, so that the renderer builds one program for them all
      const material = painted()
      material.colorNode = hashOf(instanceIndex).mul(0.5).add(0.72)
      const tall = (stretch + (side > 0 ? 1 : 0)) % 2 === 0
      const shape = tall
        ? shapes.conifer({ height: 8.5, width: 3.1, tiers: 4, sides: 5, trunk: named(context, 'bark'), boughs: named(context, 'needlesDark') })
        : shapes.conifer({ height: 6, width: 2.7, tiers: 3, sides: 6, trunk: named(context, 'bark'), boughs: named(context, 'needles') })
      const count = Math.round((side < 0 ? forest.up : forest.down) / forest.stretches)
      const seed = stretch * 2 + (side > 0 ? 1 : 0)
      drawings.push(
        scatter.lay(context, {
          shapes: [shape],
          material,
          count,
          place(index, out) {
            const drawn = hash.hash(hash.seeded(index, seed), hash.keys[2])
            out.s = from + ((stretch + hash.part(drawn, 0)) * whole) / forest.stretches
            const away = hash.part(drawn, 1) ** 1.5
            // On the valley's side a few stand on the shoulder itself, where their shadows reach the road, and the
            // rest well down the slope, their tops under the road, so that the valley lies open beside it
            let off = verge + 1.6 + away * (reach.up - 6)
            if (side > 0) off = hash.part(drawn, 2) < shoulderShare ? 1.6 + hash.part(drawn, 1) * 3 : shoulder + 7 + away * (reach.down - shoulder - 14)
            // The camp's ground is clear of them, and so is where the great tree stands and falls
            if (out.s > shelf.from - 10 && off < 30) off += 30
            if (side < 0 && out.s > 372 && out.s < 432 && off < 9) off += 9
            out.x = side * (half + off)
            out.height = groundAt(out.s, out.x, half) - 0.25
            out.turn = hash.part(drawn, 2) * turnWhole
            out.scale = 0.7 + hash.part(drawn, 3) * 0.85
          },
        }),
      )
    }
  }

  drawings.push(
    scatter.lay(context, {
      shapes: [shapes.rock({ size: 1.5, detail: 0, seed: 5, colour: named(context, 'stone') })],
      material: painted(),
      count: 320,
      place(index, out) {
        const drawn = hash.hash(index, hash.keys[5])
        out.s = from + hash.part(drawn, 0) * whole
        const side = hash.part(drawn, 1) < 0.7 ? -1 : 1
        out.x = side * (half + 1 + hash.part(drawn, 2) ** 2 * 40)
        out.height = groundAt(out.s, out.x, half) - 0.1
        out.turn = index
        out.scale = 0.35 + hash.part(drawn, 3) * 1.1
      },
    }),
  )

  // The giants, each a large piece: its bole in wood and its boughs near, a pole under cones further off
  for (const [s, off, height] of giants) {
    const x = off < 0 ? -half + off : half + off
    const near = giant(context, height, Math.round(s))
    drawings.push(
      large.piece(context, {
        levels: [
          { object: new Group().add(new Mesh(near.bole, wood(named(context, 'barkPale'), named(context, 'bark'))), new Mesh(near.boughs, painted())), from: 0 },
          { object: new Mesh(giantFar(context, height), painted()), from: giantFarFrom },
        ],
        s,
        x,
        height: groundAt(s, x, half) - 0.4,
        turn: s,
      }),
    )
  }

  // The camp: tents pitched on the shelf and up the first of the hillside, and fires among them, which glow
  const campFrom = shelf.from + 12
  const campSpan = length + tail - 24 - campFrom
  const pitched = (index: number, key: number, out: scatter.Place): void => {
    const drawn = hash.hash(index, key)
    out.s = campFrom + hash.part(drawn, 0) * campSpan
    const side = hash.part(drawn, 1) < 0.72 ? 1 : -1
    out.x = side * (half + 2.2 + hash.part(drawn, 2) * (side > 0 ? shelf.width - 5 : 9))
    out.height = groundAt(out.s, out.x, half) - 0.05
  }
  drawings.push(
    scatter.lay(context, {
      shapes: [shapes.tint(new ConeGeometry(1.7, 2.3, 4).translate(0, 1.15, 0), named(context, 'canvas'))],
      material: painted(),
      count: 70,
      place(index, out) {
        pitched(index, hash.keys[0], out)
        out.turn = index * 0.7
        out.scale = 0.8 + hash.hash(index, hash.keys[1]) * 0.6
      },
    }),
  )
  const flame = new MeshStandardNodeMaterial({ color: '#000000', roughness: 1 })
  const beat = float(instanceIndex).mul(2.3)
  flame.emissiveNode = color(named(context, 'ember')).mul(sin(context.nodes.time.mul(9).add(beat)).mul(sin(context.nodes.time.mul(5.3).add(beat.mul(1.7)))).mul(0.3).add(1.25))
  drawings.push(
    scatter.lay(context, {
      shapes: [new ConeGeometry(0.42, 1.1, 5).translate(0, 0.55, 0)],
      material: flame,
      count: 26,
      place(index, out) {
        pitched(index, hash.keys[4], out)
        out.scale = 0.8 + hash.hash(index, hash.keys[2]) * 0.5
      },
    }),
  )

  for (const one of drawings) {
    one.object.traverse((object) => {
      object.castShadow = true
      object.receiveShadow = true
    })
    group.add(one.object)
  }
  return {
    object: group,
    dispose() {
      for (const one of drawings) one.dispose()
    },
  }
}

// ───── The air ─────

// How deep under the road the valley's mist is whole, and how high over the road the low fog reaches
const mistDeep = 13
const fogTop = 3.2
// The shafts drawn where no shadow map cuts them from the sun: how far apart they lie along the road, how wide
// each is across the sun's light and how far it reaches up towards the sun
const shafts = { every: 30, width: 9, reach: 36 }

// The air: fog, and shafts of sun. The fog is three things laid together: the distance, which pales
// everything far off; the valley's mist, which is whole a little way under the road, so that the ground sinks
// into it; and low fog over the road, in drifts that move with the game's time. At a tier with a shadow map the
// shafts are cut from the sun's light over the whole picture; at any other they are sheets of light that rise
// from the road towards the sun, each in bands, so that from the rig they lie over the road as the beams do
const air: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  // How high the road lies in the world where the mass is, which the fog's heights are counted from
  const floor = uniform(0)
  const at = new Vector3()

  const far = positionView.z.negate()
  const over = positionWorld.y.sub(floor)
  const drift = context.nodes.time.mul(0.35)
  const wisps = mx_noise_float(vec3(positionWorld.x.mul(0.07).add(drift), positionWorld.y.mul(0.2), positionWorld.z.mul(0.07).add(drift.mul(0.6)))).mul(0.5).add(0.5)
  const low = smoothstep(0, fogTop, over).oneMinus().mul(smoothstep(-2.5, 0, over)).mul(smoothstep(0.2, 0.75, wisps)).mul(smoothstep(6, 30, far)).mul(smoothstep(80, 170, far).oneMinus()).mul(0.45)
  const distance = smoothstep(26, 250, far).pow(1.25).mul(0.94)
  const sunken = smoothstep(1.5, mistDeep, over.negate())
  const thick = max(sunken, distance.oneMinus().mul(low.oneMinus()).oneMinus())
  const fog = vec4(mix(output.rgb, haze(context, positionWorld.sub(cameraPosition).normalize()), thick), output.a)

  const sheets: InstancedMesh<PlaneGeometry, MeshBasicNodeMaterial>[] = []
  if (play && context.quality.shadows !== 'map') {
    const count = Math.max(1, Math.floor(play.strip.length / shafts.every))
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false })
    // Bright in bands along the sheet, fading to nothing at its edges, at its top and where it meets the road
    const across = uv().x
    const bands = sin(across.mul(23).add(float(instanceIndex).mul(1.9))).mul(0.5).add(0.5).mul(sin(across.mul(7.3)).mul(0.5).add(0.5))
    const edges = smoothstep(0, 0.2, across).mul(smoothstep(0.8, 1, across).oneMinus()).mul(smoothstep(0, 0.1, uv().y)).mul(smoothstep(0.3, 1, uv().y).oneMinus())
    material.colorNode = color(named(context, 'sunlight'))
    material.opacityNode = bands.mul(edges).mul(0.26)
    const shape = new PlaneGeometry(1, 1).translate(0.5, 0.5, 0)
    const mesh = new InstancedMesh(shape, material, count)
    const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
    const matrix = new Matrix4()
    const rise = new Vector3()
    const flat = new Vector3()
    const wide = new Vector3()
    for (let index = 0; index < count; index++) {
      // Each sheet starts on the road, a little to one side or the other, lies level across the sun's light
      // and rises along it
      const drawn = hash.hash(hash.seeded(index, 41), hash.keys[0])
      context.shape.frame((index + 0.5) * shafts.every, (hash.part(drawn, 0) - 0.5) * play.strip.width, frame)
      rise.copy(sunward).multiplyScalar(shafts.reach * (0.8 + hash.part(drawn, 1) * 0.4))
      wide.crossVectors(sunward, frame.up).normalize()
      flat.crossVectors(wide, rise).normalize()
      frame.origin.addScaledVector(frame.up, 0.2).addScaledVector(wide, -shafts.width / 2)
      mesh.setMatrixAt(index, matrix.makeBasis(wide.multiplyScalar(shafts.width), rise, flat).setPosition(frame.origin))
    }
    mesh.computeBoundingSphere()
    mesh.raycast = () => undefined
    mesh.renderOrder = 2
    sheets.push(mesh)
    group.add(mesh)
  }

  const centre = context.play.centre
  return {
    object: group,
    fog,
    update() {
      const alpha = context.play.alpha
      floor.value = context.shape.place(centre.lastS + (centre.s - centre.lastS) * alpha, 0, 0, at).y
    },
    dispose() {
      for (const mesh of sheets) {
        mesh.geometry.dispose()
        mesh.material.dispose()
        mesh.dispose()
      }
    },
  }
}

// ───── The finale ─────

// The finale: once the count reaches critical mass the dawn breaks over the mass itself, a column of gold
// light that stands about it and goes with it, with a ring of it spread on the road
const finale: Part = (context) => {
  const critical = context.level?.play.stars[1] ?? Number.POSITIVE_INFINITY
  const group = new Group()
  const gold = color(named(context, 'sunGlow'))
  const columnShape = new CylinderGeometry(4.6, 5.4, 16, 40, 1, true).translate(0, 8, 0)
  const column = new MeshStandardNodeMaterial({ color: '#000000', transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false })
  const rays = sin(atan(positionLocal.x, positionLocal.z).mul(9).add(context.nodes.time.mul(0.8))).mul(0.3).add(0.7)
  const fades = smoothstep(0, 16, positionLocal.y).oneMinus()
  column.emissiveNode = gold.mul(rays).mul(fades).mul(0.65)
  column.opacityNode = rays.mul(fades).mul(0.42)
  const ringShape = new PlaneGeometry(22, 22).rotateX(-Math.PI / 2).translate(0, 0.06, 0)
  const ring = new MeshStandardNodeMaterial({ color: '#000000', transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const out = uv().sub(0.5).length().mul(2)
  const spread = smoothstep(0.3, 0.52, out).mul(smoothstep(0.52, 1, out).oneMinus())
  ring.emissiveNode = gold.mul(spread).mul(0.8)
  ring.opacityNode = spread.mul(0.6)
  group.add(new Mesh(columnShape, column), new Mesh(ringShape, ring))
  group.traverse((object) => {
    object.frustumCulled = false
    object.raycast = () => undefined
  })
  group.visible = false
  const centre = context.play.centre
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const basis = new Matrix4()
  return {
    object: group,
    update() {
      group.visible = context.play.count >= critical
      if (!group.visible) return
      const alpha = context.play.alpha
      context.shape.frame(centre.lastS + (centre.s - centre.lastS) * alpha, centre.lastX + (centre.x - centre.lastX) * alpha, frame)
      group.quaternion.setFromRotationMatrix(basis.makeBasis(frame.across, frame.up, frame.along.negate()))
      group.position.copy(frame.origin)
    },
    dispose() {
      columnShape.dispose()
      column.dispose()
      ringShape.dispose()
      ring.dispose()
    },
  }
}

// ───── The crowds ─────

// A unit of the mass: a forester in a hood, round where the army is all edges. Its body is the mass's own
// colour, and it wears a dark band on the side the mass is heading, so that a turn is seen. It hops as it goes
// and stands larger by its rank; near the rig it leans into its stride, one way and then the other
const foresterShape = (context: LookContext): BufferGeometry => {
  const shape = shapes.join([
    shapes.tint(new CapsuleGeometry(0.16, 0.24, 3, 8).translate(0, 0.28, 0), context.palette.unit),
    shapes.tint(new SphereGeometry(0.115, 8, 6).translate(0, 0.6, 0), named(context, 'skin')),
    shapes.tint(new ConeGeometry(0.15, 0.24, 8).translate(0, 0.74, -0.01), named(context, 'hood')),
  ])
  shape.deleteAttribute('uv')
  return shape
}
const units: CrowdSkin = {
  near(context) {
    const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6 })
    // Along the shape's own z, counted towards the way the mass heads: the strip's far end is against z
    const ahead = positionGeometry.z.mul(context.nodes.heading).negate()
    const band = smoothstep(0.03, 0.06, ahead).mul(smoothstep(0.53, 0.56, positionGeometry.y)).mul(smoothstep(0.63, 0.66, positionGeometry.y).oneMinus())
    material.colorNode = mix(vec3(1, 1, 1), vec3(0.2, 0.17, 0.17), band)
    return { geometry: foresterShape(context), material }
  },
  middle: (context) => ({ geometry: new OctahedronGeometry(0.23, 0).scale(1, 1.5, 1).translate(0, 0.36, 0), material: new MeshStandardNodeMaterial({ color: context.palette.unit, roughness: 0.7, flatShading: true }) }),
  motion: motion.chain(motion.ranked(0.45), motion.bob(0.1, 2.4)),
  poses(context) {
    const rest = foresterShape(context)
    const made = [-1, 1].map((side) =>
      shapes.moved(rest, (at) => {
        at.z -= at.y * 0.22
        at.x += side * at.y * 0.16
        at.y *= side > 0 ? 1.06 : 0.93
      }),
    )
    rest.dispose()
    return made
  },
}

// The army's bones: a body, two arms, two legs, and a spear that goes with the right hand. A spear is a bone
// with a bone hung from its tip, so that the whole of its shaft follows it and does not bend
const bones: Figure['bones'] = [
  { name: 'hips', at: [0, 0.36, 0] },
  { name: 'chest', parent: 'hips', at: [0, 0.2, 0] },
  { name: 'head', parent: 'chest', at: [0, 0.17, 0] },
  { name: 'armL', parent: 'chest', at: [-0.18, 0.09, 0] },
  { name: 'handL', parent: 'armL', at: [0, -0.28, 0] },
  { name: 'armR', parent: 'chest', at: [0.18, 0.09, 0] },
  { name: 'handR', parent: 'armR', at: [0, -0.28, 0] },
  { name: 'spear', parent: 'handR', at: [0.05, -0.3, 0] },
  { name: 'spearTip', parent: 'spear', at: [0, 1.25, 0] },
  { name: 'legL', parent: 'hips', at: [-0.08, 0, 0] },
  { name: 'footL', parent: 'legL', at: [0, -0.35, 0] },
  { name: 'legR', parent: 'hips', at: [0.08, 0, 0] },
  { name: 'footR', parent: 'legR', at: [0, -0.35, 0] },
]
// A soldier marches: legs and the free arm swing, the body rises at each step and the spear is carried upright
const marching: Figure = {
  bones,
  clips: {
    march: {
      seconds: 0.9,
      tracks: {
        legL: [{ at: 0, turn: [0.65, 0, 0] }, { at: 0.5, turn: [-0.65, 0, 0] }],
        legR: [{ at: 0, turn: [-0.65, 0, 0] }, { at: 0.5, turn: [0.65, 0, 0] }],
        armL: [{ at: 0, turn: [-0.8, 0, 0.15] }, { at: 0.5, turn: [0.8, 0, 0.15] }],
        armR: [{ at: 0, turn: [0.12, 0, -0.1] }, { at: 0.5, turn: [-0.12, 0, -0.1] }],
        hips: [{ at: 0, move: [0, 0, 0] }, { at: 0.25, move: [0, 0.05, 0] }, { at: 0.5, move: [0, 0, 0] }, { at: 0.75, move: [0, 0.05, 0] }],
      },
    },
  },
}
// A sentry keeps watch where he stands: he looks one way down the road and then the other, shifts his weight,
// and lifts his spear and grounds it again
const watching: Figure = {
  bones,
  clips: {
    watch: {
      seconds: 2.6,
      tracks: {
        head: [{ at: 0, turn: [0, 0.75, 0] }, { at: 0.5, turn: [0, -0.75, 0] }],
        chest: [{ at: 0, turn: [0, 0.2, 0.05] }, { at: 0.5, turn: [0, -0.2, -0.05] }],
        hips: [{ at: 0, move: [0.03, 0, 0] }, { at: 0.5, move: [-0.03, 0, 0] }],
        armR: [{ at: 0, turn: [-0.1, 0, -0.1] }, { at: 0.25, turn: [-0.55, 0, -0.1] }, { at: 0.5, turn: [-0.1, 0, -0.1] }],
      },
    },
  },
}

// A man of the army, all edges: a boxed body under an iron cap that comes to a point, and a spear. A sentry
// carries a shield on his left arm and a crest on his cap, which a soldier does not
function armed(context: LookContext, of: Figure, sentry: boolean): BufferGeometry {
  const cloth = named(context, sentry ? 'sentry' : 'soldier')
  const iron = named(context, 'iron')
  const head = figure.restAt(of, 'head', new Vector3())
  const hand = figure.restAt(of, 'spear', new Vector3())
  const parts = [
    shapes.tint(new BoxGeometry(0.28, 0.32, 0.16, 1, 2, 1).translate(0, 0.52, 0), cloth),
    shapes.tint(new BoxGeometry(0.17, 0.15, 0.17).translate(head.x, head.y + 0.03, head.z), named(context, 'skin')),
    shapes.tint(new ConeGeometry(0.15, 0.2, 4).rotateY(Math.PI / 4).translate(head.x, head.y + 0.2, head.z), iron),
    shapes.tint(new BoxGeometry(0.08, 0.3, 0.09, 1, 3, 1).translate(-0.18, 0.49, 0), cloth),
    shapes.tint(new BoxGeometry(0.08, 0.3, 0.09, 1, 3, 1).translate(0.18, 0.49, 0), cloth),
    shapes.tint(new BoxGeometry(0.1, 0.36, 0.11, 1, 3, 1).translate(-0.08, 0.18, 0), iron),
    shapes.tint(new BoxGeometry(0.1, 0.36, 0.11, 1, 3, 1).translate(0.08, 0.18, 0), iron),
    shapes.tint(new BoxGeometry(0.03, 1.2, 0.03).translate(hand.x, hand.y + 0.6, hand.z), named(context, 'barkPale')),
    shapes.tint(new ConeGeometry(0.05, 0.16, 4).translate(hand.x, hand.y + 1.28, hand.z), iron),
  ]
  if (sentry) {
    parts.push(shapes.tint(new BoxGeometry(0.05, 0.34, 0.3).translate(-0.25, 0.45, 0), iron))
    parts.push(shapes.tint(new BoxGeometry(0.03, 0.12, 0.2).translate(head.x, head.y + 0.3, head.z), named(context, 'crest')))
  }
  const shape = shapes.join(parts)
  shape.deleteAttribute('uv')
  return figure.weigh(shape, of, 8)
}
// Further off, a block under a pointed cap in the same cloth
const armedFar = (context: LookContext, sentry: boolean): BufferGeometry => {
  const far = shapes.join([
    shapes.tint(new BoxGeometry(0.3, 0.6, 0.18).translate(0, 0.3, 0), named(context, sentry ? 'sentry' : 'soldier')),
    shapes.tint(new ConeGeometry(0.16, 0.3, 4).rotateY(Math.PI / 4).translate(0, 0.75, 0), named(context, 'iron')),
  ])
  far.deleteAttribute('uv')
  return far
}
const soldier: CrowdSkin = {
  near: (context) => ({ geometry: armed(context, marching, false), material: painted() }),
  middle: (context) => ({ geometry: armedFar(context, false), material: painted() }),
  figure: marching,
}
const sentry: CrowdSkin = {
  near: (context) => ({ geometry: armed(context, watching, true), material: painted() }),
  middle: (context) => ({ geometry: armedFar(context, true), material: painted() }),
  figure: watching,
}

// One of the horde: hunched, horned and many. It has no skeleton, since there are six thousand of it: it heaves
// and sways in the vertex stage, each on its own beat
const horde: CrowdSkin = {
  near(context) {
    const shape = shapes.join([
      shapes.tint(new ConeGeometry(0.24, 0.6, 5).translate(0, 0.3, 0), context.palette.threat),
      shapes.tint(new ConeGeometry(0.06, 0.26, 4).rotateZ(0.7).translate(-0.16, 0.56, 0), named(context, 'horn')),
      shapes.tint(new ConeGeometry(0.06, 0.26, 4).rotateZ(-0.7).translate(0.16, 0.56, 0), named(context, 'horn')),
    ])
    shape.deleteAttribute('uv')
    return { geometry: shape, material: painted() }
  },
  // The horde is seen from far off for most of the level, so its further form is the one that tells it: taller
  // than the nearer one, and its horns long and pale, so that the whole of it bristles
  middle(context) {
    const shape = shapes.join([
      shapes.tint(new ConeGeometry(0.27, 0.8, 4).translate(0, 0.4, 0), context.palette.threat),
      shapes.tint(new ConeGeometry(0.09, 0.5, 3).rotateZ(0.8).translate(-0.24, 0.78, 0), named(context, 'horn')),
      shapes.tint(new ConeGeometry(0.09, 0.5, 3).rotateZ(-0.8).translate(0.24, 0.78, 0), named(context, 'horn')),
    ])
    shape.deleteAttribute('uv')
    return { geometry: shape, material: painted() }
  },
  motion: motion.chain(motion.bob(0.07, 2.2), motion.sway(0.09, 1.1)),
}

// A shot: an arrow alight, which glows as it flies up the valley, brightest at its head. A smoothstep's edges go
// in rising order, since GLSL leaves it undefined otherwise
const shots: CrowdSkin = {
  near(context) {
    const material = new MeshStandardNodeMaterial({ color: context.palette.shot, roughness: 0.5 })
    material.emissiveNode = color(context.palette.shot).mul(smoothstep(-0.3, 0.1, positionGeometry.z).oneMinus().mul(1.1).add(0.25))
    return { geometry: new BoxGeometry(0.05, 0.05, 0.62).translate(0, 0.42, 0), material }
  },
}

// ───── The props ─────

// What a gate's label says of the count, by its first sign
const toneOf = (label: string): 'plain' | 'gain' | 'loss' => {
  const sign = label.charAt(0)
  return sign === '+' || sign === '×' ? 'gain' : sign === '−' || sign === '-' || sign === '÷' ? 'loss' : 'plain'
}

// How tall a gate stands, and how thick its posts are
const gateHeight = 2.7
const postWidth = 0.2

// A gate is a frame of three logs, two posts and a beam laid over them, with a pane of light hung in it, in the
// colour of what its label says of the count: greyed while the gate is sealed, and gone once it is taken
const gates: PropSkin<GateState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const group = new Group()
  const timber = wood(named(context, 'barkPale'), named(context, 'bark'), logRings)
  const postShape = new CylinderGeometry(postWidth * 0.42, postWidth * 0.5, gateHeight, 7).translate(0, gateHeight / 2, 0)
  const posts = new InstancedMesh(postShape, timber, room * 2)
  const beamShape = new CylinderGeometry(postWidth * 0.42, postWidth * 0.42, 1, 7).rotateZ(Math.PI / 2)
  const beams = new InstancedMesh(beamShape, timber, room)
  const paneShape = new PlaneGeometry(1, 1).translate(0, 0.5, 0)
  const paneMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  paneMaterial.opacityNode = sin(context.nodes.time.mul(2.4).add(positionGeometry.y.mul(6))).mul(0.08).add(0.4)
  const panes = new InstancedMesh(paneShape, paneMaterial, room)
  for (const mesh of [posts, beams, panes]) {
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
        context.shape.frame(gate.s, gate.x + (side === 0 ? -1 : 1) * (width / 2 - postWidth / 2), frame)
        posts.setMatrixAt(index * 2 + side, matrix.makeBasis(frame.across, frame.up, frame.along.negate()).setPosition(frame.origin))
      }
      context.shape.frame(gate.s, gate.x, frame)
      frame.origin.addScaledVector(frame.up, gateHeight)
      beams.setMatrixAt(index, matrix.makeBasis(frame.across.multiplyScalar(width + 0.3), frame.up, frame.along.negate()).setPosition(frame.origin))
      if (gate.taken) panes.setMatrixAt(index, gone)
      else {
        context.shape.frame(gate.s, gate.x, frame)
        panes.setMatrixAt(index, matrix.makeBasis(frame.across.multiplyScalar(width - postWidth), frame.up.multiplyScalar(gateHeight), frame.along.negate()).setPosition(frame.origin))
      }
      panes.setColorAt(index, gate.sealed ? sealed : tones[toneOf(gate.label)])
      posts.instanceMatrix.needsUpdate = true
      beams.instanceMatrix.needsUpdate = true
      panes.instanceMatrix.needsUpdate = true
      if (panes.instanceColor) panes.instanceColor.needsUpdate = true
    },
    show(count) {
      posts.count = count * 2
      beams.count = count
      panes.count = count
    },
    dispose() {
      postShape.dispose()
      beamShape.dispose()
      timber.dispose()
      paneShape.dispose()
      paneMaterial.dispose()
      posts.dispose()
      beams.dispose()
      panes.dispose()
    },
  }
}

// How far apart a wall's stakes stand, and how tall they are
const stakeEvery = 0.5
const stakeHeight = 1.05

// A wall is a palisade: a row of sharpened stakes from where it starts to where it ends, each a little off the
// height and the lean of the last. An open wall has none
const walls: PropSkin<WallState> = (context, capacity) => {
  const data = context.level?.play.strip.walls ?? []
  const firsts: number[] = []
  let total = 0
  for (let index = 0; index < Math.max(1, capacity); index++) {
    firsts.push(total)
    const wall = data[index]
    total += wall ? Math.max(1, Math.round((wall.s[1] - wall.s[0]) / stakeEvery)) : 0
  }
  firsts.push(total)
  const shape = shapes.join([new CylinderGeometry(0.1, 0.12, stakeHeight * 0.8, 6).translate(0, stakeHeight * 0.4, 0), new ConeGeometry(0.1, stakeHeight * 0.2, 6).translate(0, stakeHeight * 0.9, 0)])
  const material = wood(named(context, 'barkPale'), named(context, 'bark'), logRings)
  const mesh = new InstancedMesh(shape, material, Math.max(1, total))
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  // Whether each wall was last drawn standing, or not drawn at all yet
  const standing = new Int8Array(Math.max(1, capacity)).fill(-1)

  return {
    object: mesh,
    set(index, wall) {
      const one = data[index]
      const stands = wall.open ? 0 : 1
      if (!one || standing[index] === stands) return
      standing[index] = stands
      const count = firsts[index + 1] - firsts[index]
      for (let stake = 0; stake < count; stake++) {
        const drawn = hash.hash(firsts[index] + stake, hash.keys[1])
        context.shape.frame(one.s[0] + ((stake + 0.5) * (one.s[1] - one.s[0])) / count, one.x + (hash.part(drawn, 0) - 0.5) * 0.06, frame)
        const tall = stands * (0.85 + hash.part(drawn, 1) * 0.3)
        mesh.setMatrixAt(firsts[index] + stake, matrix.makeBasis(frame.across.multiplyScalar(stands), frame.up.multiplyScalar(tall), frame.along.multiplyScalar(-stands)).setPosition(frame.origin))
      }
      mesh.instanceMatrix.needsUpdate = true
    },
    show(count) {
      mesh.count = count > 0 ? firsts[Math.min(count, firsts.length - 1)] : 0
    },
    dispose() {
      shape.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// A barricade's logs: how thick each is, and how many are stacked in it while it is whole
const logThick = 0.24
const logsWhole = 3

// A blocker with no name of its own is a barricade of stacked logs across its width. A log is lifted off it for
// each share of its count that is shot away, the top one first, and the last goes as it breaks
const barricade: PropSkin<BlockerState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const shape = new CylinderGeometry(logThick, logThick, 1, 8).rotateZ(Math.PI / 2)
  const material = wood(named(context, 'barkPale'), named(context, 'bark'), logRings)
  const mesh = new InstancedMesh(shape, material, room * logsWhole)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined
  const blockers = context.level?.play.blockers
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  matrix.makeScale(0, 0, 0)
  for (let place = 0; place < room * logsWhole; place++) mesh.setMatrixAt(place, matrix)
  // What was last written of each: where it stands and how many logs it has
  const written = new Float64Array(room * 3).fill(Number.NaN)
  // Where each log lies in the stack: two on the road, a little apart along it, and one in the notch over them
  const stack: readonly (readonly [along: number, up: number])[] = [
    [-logThick, logThick],
    [logThick, logThick],
    [0, logThick * 2.7],
  ]

  function lay(index: number, s: number, x: number, logs: number): void {
    if (written[index * 3] === s && written[index * 3 + 1] === x && written[index * 3 + 2] === logs) return
    written[index * 3] = s
    written[index * 3 + 1] = x
    written[index * 3 + 2] = logs
    const width = blockers?.[index]?.width ?? 1
    for (let log = 0; log < logsWhole; log++) {
      const shown = log < logs ? 1 : 0
      context.shape.frame(s, x, frame)
      frame.origin.addScaledVector(frame.along, stack[log][0]).addScaledVector(frame.up, stack[log][1])
      mesh.setMatrixAt(index * logsWhole + log, matrix.makeBasis(frame.across.multiplyScalar(width * shown), frame.up.multiplyScalar(shown), frame.along.multiplyScalar(-shown)).setPosition(frame.origin))
    }
    mesh.instanceMatrix.needsUpdate = true
  }

  return {
    object: mesh,
    set(index, blocker) {
      const whole = blockers?.[index]?.count ?? blocker.count
      const share = whole > 0 ? Math.max(0, Math.min(1, blocker.count / whole)) : 0
      lay(index, blocker.s, blocker.x, blocker.broken ? 0 : Math.max(1, Math.ceil(share * logsWhole)))
    },
    move(index, s, x) {
      const logs = written[index * 3 + 2]
      if (!Number.isNaN(logs)) lay(index, s, x, logs)
    },
    show(count) {
      mesh.count = count * logsWhole
    },
    dispose() {
      shape.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// A rope's strands, and how thick each is while the rope is whole
const strands = 3
const strandThick = 0.07

// A rope: two stakes driven in at its ends, and strands of rope strung between them. As its count is shot away
// its strands part one by one, the top one first, and those left wear thin; broken, the stakes stand bare
const rope: PropSkin<BlockerState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const group = new Group()
  const stakeShape = new CylinderGeometry(0.09, 0.12, 1.45, 6).translate(0, 0.72, 0)
  const stakeMaterial = wood(named(context, 'barkPale'), named(context, 'bark'), logRings)
  const stakes = new InstancedMesh(stakeShape, stakeMaterial, room * 2)
  const strandShape = new CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2)
  const strandMaterial = new MeshStandardNodeMaterial({ color: named(context, 'rope'), roughness: 0.8 })
  const lines = new InstancedMesh(strandShape, strandMaterial, room * strands)
  for (const mesh of [stakes, lines]) {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    group.add(mesh)
  }
  const blockers = context.level?.play.blockers
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  matrix.makeScale(0, 0, 0)
  for (let place = 0; place < room * 2; place++) stakes.setMatrixAt(place, matrix)
  for (let place = 0; place < room * strands; place++) lines.setMatrixAt(place, matrix)
  // What was last written of each: where it stands, and the share of its count that is left, or -1 broken
  const written = new Float64Array(room * 3).fill(Number.NaN)

  function lay(index: number, s: number, x: number, share: number): void {
    if (written[index * 3] === s && written[index * 3 + 1] === x && written[index * 3 + 2] === share) return
    written[index * 3] = s
    written[index * 3 + 1] = x
    written[index * 3 + 2] = share
    const width = blockers?.[index]?.width ?? 1
    for (let side = 0; side < 2; side++) {
      context.shape.frame(s, x + (side === 0 ? -1 : 1) * (width / 2), frame)
      stakes.setMatrixAt(index * 2 + side, matrix.makeBasis(frame.across, frame.up, frame.along.negate()).setPosition(frame.origin))
    }
    const left = share < 0 ? 0 : Math.max(1, Math.ceil(share * strands))
    // Those left are as thick as the share of the rope that is, and never thinner than a third of a whole one
    const thick = strandThick * Math.max(0.34, Math.min(1, share * strands - (left - 1)) * 0.5 + 0.5 * Math.max(0, share))
    for (let strand = 0; strand < strands; strand++) {
      const shown = strand < left ? 1 : 0
      context.shape.frame(s, x, frame)
      frame.origin.addScaledVector(frame.up, 0.42 + strand * 0.4)
      lines.setMatrixAt(index * strands + strand, matrix.makeBasis(frame.across.multiplyScalar(width * shown), frame.up.multiplyScalar(thick * shown), frame.along.multiplyScalar(-thick * shown)).setPosition(frame.origin))
    }
    stakes.instanceMatrix.needsUpdate = true
    lines.instanceMatrix.needsUpdate = true
  }

  return {
    object: group,
    set(index, blocker) {
      const whole = blockers?.[index]?.count ?? blocker.count
      lay(index, blocker.s, blocker.x, blocker.broken || !(whole > 0) ? -1 : Math.max(0, Math.min(1, blocker.count / whole)))
    },
    move(index, s, x) {
      const share = written[index * 3 + 2]
      if (!Number.isNaN(share)) lay(index, s, x, share)
    },
    show(count) {
      stakes.count = count * 2
      lines.count = count * strands
    },
    dispose() {
      stakeShape.dispose()
      stakeMaterial.dispose()
      strandShape.dispose()
      strandMaterial.dispose()
      stakes.dispose()
      lines.dispose()
    },
  }
}

// The great tree: how far off the road's left edge its foot stands and how far past the end of the patch it
// falls on; how far across the road its top comes down; how far back along the road it leans for each unit it
// leans out over it, while it stands; how far it leans while its rope is whole, and how far by the time the
// rope is worn through, in radians from upright; and how high up its trunk the rope is tied
const tree = { off: 1.7, past: 0.8, across: 6.4, back: 0.4, lean: 0.2, strained: 0.47, tied: 0.4 }

// How far the great tree leans from upright, in radians, by the share of its rope that is left and by what is
// left of its fall. While it stands, it leans the further out over the road the less rope holds it; once the
// rope is through it goes over, slowly at first, to lie along the road. Told nothing of its rope, it stands as
// it does with the rope whole
function treeLean(bound: number, left: number, falling: boolean): number {
  const worn = 1 - Math.max(0, Math.min(1, bound))
  const held = tree.lean + (tree.strained - tree.lean) * worn ** 1.15
  if (!falling) return held
  const fallen = 1 - Math.max(0, Math.min(1, left))
  return tree.strained + (Math.PI / 2 - 0.035 - tree.strained) * fallen * fallen
}

// The level's set piece, the tree: a giant that stands at the far end of the stretch it will fall on, off the
// road's left edge, leaning out over the road the horde takes and held back by one rope, tied high on its trunk
// and staked by the road where the rope's count stands. The rope is drawn here, since it follows the tree: it
// thins as it is worn, and the tree leans further, so that the fell is seen coming from down the road. When the
// rope is through, the tree goes over along the road
const fallingTree: PropSkin<SetPieceState> = (context, capacity) => {
  const group = new Group()
  const play = context.level?.play
  const half = (play?.strip.width ?? 8) / 2
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const made: { geometry: BufferGeometry; material: NodeMaterial }[] = []
  const hold = <G extends BufferGeometry, M extends NodeMaterial>(geometry: G, material: M): Mesh<G, M> => {
    made.push({ geometry, material })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    return mesh
  }

  interface Standing {
    readonly trunk: Group
    readonly tether: Mesh
    // Where its foot is, which way is up there and which way it falls, and where its rope is staked
    readonly foot: Vector3
    readonly up: Vector3
    readonly out: Vector3
    readonly over: Vector3
    readonly stake: Vector3 | null
    readonly height: number
    bound: number
    left: number
    falling: boolean
    posed: number
  }
  const standing: (Standing | null)[] = []
  const leaning = new Vector3()
  const forward = new Vector3()
  const tied = new Vector3()
  const span = new Vector3()
  const way = new Vector3()
  const side = new Vector3()

  // Builds a tree the first time it is told of: its size is the patch's, which the rules keep in the piece
  function raise(index: number, piece: SetPieceState): Standing {
    const length = piece.state[0] > 0 ? piece.state[0] : 30
    const height = length + tree.past
    const s = piece.s + length / 2 + tree.past
    const x = piece.x - half - tree.off
    context.shape.frame(s, x, frame)
    const foot = frame.origin.clone().addScaledVector(frame.up, groundAt(s, x, half) - 0.5)
    // While it stands it leans out over the road, where the lean is seen from down the road, and a little back
    // along it; it falls back down the road, towards its near end, and in across it
    const out = frame.across.clone().addScaledVector(frame.along, -tree.back).normalize()
    const over = frame.along.clone().multiplyScalar(-length).addScaledVector(frame.across, tree.across).normalize()
    const up = frame.up.clone()

    const shape = giant(context, height, 7)
    const trunk = new Group()
    trunk.name = 'tree'
    trunk.add(hold(shape.bole, wood(named(context, 'barkPale'), named(context, 'bark'))), hold(shape.boughs, painted()))
    trunk.matrixAutoUpdate = false
    const tether = hold(new CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0), new MeshStandardNodeMaterial({ color: named(context, 'rope'), roughness: 0.8 }))
    tether.name = 'tether'
    tether.matrixAutoUpdate = false
    group.add(trunk, tether)

    // The rope's stake is the blocker that frees this piece, where the level lays one
    const holder = (play?.blockers ?? []).find((blocker) => blocker.frees?.setPieces?.includes(index))
    const stake = holder ? context.shape.place(holder.s, holder.x, 1.3, new Vector3()) : null
    return { trunk, tether, foot, up, out, over, stake, height, bound: 1, left: 1, falling: false, posed: Number.NaN }
  }

  // Sets a tree at its lean, and its rope from the stake to where it is tied
  function pose(one: Standing): void {
    const lean = treeLean(one.bound, one.left, one.falling)
    if (lean === one.posed) return
    one.posed = lean
    // The way it leans comes round from out over the road to along it as it goes over
    const fallen = one.falling ? 1 - Math.max(0, Math.min(1, one.left)) : 0
    way.copy(one.out).lerp(one.over, smooth(fallen * 2.5)).normalize()
    side.crossVectors(one.up, way).normalize()
    leaning.copy(one.up).multiplyScalar(Math.cos(lean)).addScaledVector(way, Math.sin(lean))
    forward.crossVectors(side, leaning)
    one.trunk.matrix.makeBasis(side, leaning, forward).setPosition(one.foot)
    one.trunk.matrixWorldNeedsUpdate = true

    const roped = one.stake !== null && !one.falling && one.bound > 0
    one.tether.visible = roped
    if (!roped || !one.stake) return
    tied.copy(one.foot).addScaledVector(leaning, one.height * tree.tied)
    span.subVectors(tied, one.stake)
    const long = span.length()
    span.divideScalar(long)
    // The rope's own upright runs from the stake to the knot, and it is as thick as the share of it left
    const thick = 0.05 + 0.12 * one.bound
    forward.crossVectors(side, span).normalize()
    leaning.crossVectors(span, forward).normalize()
    one.tether.matrix.makeBasis(leaning.multiplyScalar(thick), span.multiplyScalar(long), forward.multiplyScalar(thick)).setPosition(one.stake)
    one.tether.matrixWorldNeedsUpdate = true
  }

  for (let index = 0; index < capacity; index++) standing.push(null)
  return {
    object: group,
    set(index, piece) {
      const one = (standing[index] ??= raise(index, piece))
      one.left = piece.left
      one.falling = piece.stage !== 'armed'
      pose(one)
    },
    bound(index, left) {
      const one = standing[index]
      if (!one) return
      one.bound = left
      pose(one)
    },
    show(count) {
      group.visible = count > 0
    },
    dispose() {
      for (const one of made) {
        one.geometry.dispose()
        one.material.dispose()
      }
    },
  }
}

// The captain's bones are the army's, and he has two clips of his own: he stands and breathes, and he hurls
const commanding: Figure = {
  bones,
  clips: {
    stand: {
      seconds: 3.2,
      tracks: {
        chest: [{ at: 0, turn: [0.04, 0.12, 0] }, { at: 0.5, turn: [-0.05, -0.12, 0] }],
        head: [{ at: 0, turn: [0, -0.3, 0] }, { at: 0.5, turn: [0, 0.3, 0] }],
        armL: [{ at: 0, turn: [0, 0, 0.25] }, { at: 0.5, turn: [0.1, 0, 0.35] }],
        hips: [{ at: 0, move: [0, 0, 0] }, { at: 0.5, move: [0, 0.02, 0] }],
      },
    },
    hurl: {
      seconds: 1.5,
      tracks: {
        armL: [{ at: 0, turn: [-2.6, 0, 0.2] }, { at: 0.55, turn: [-3.3, 0, 0.3] }, { at: 0.8, turn: [-0.5, 0, 0.2] }],
        chest: [{ at: 0, turn: [-0.25, 0.3, 0] }, { at: 0.55, turn: [-0.35, 0.4, 0] }, { at: 0.8, turn: [0.4, -0.3, 0] }],
        hips: [{ at: 0, move: [0, 0, 0] }, { at: 0.8, move: [0, -0.05, 0.05] }],
      },
    },
  },
}
// How many times a soldier's size the captain stands, and over how many ticks he passes from one clip to the
// other
const captainSize = 3.4
const captainEase = 14

// The boss is the army's captain: a man of the army many times its size, cloaked and crested, on a mixer of his
// own. He stands and looks about him, and while an attack of his is under way he hurls. He is gone once he falls
const captain: PropSkin<BossState> = (context, capacity) => {
  const group = new Group()
  const head = figure.restAt(commanding, 'head', new Vector3())
  const hand = figure.restAt(commanding, 'spear', new Vector3())
  const shape = shapes.join([
    shapes.tint(new BoxGeometry(0.34, 0.34, 0.2, 1, 2, 1).translate(0, 0.52, 0), context.palette.boss),
    shapes.tint(new BoxGeometry(0.4, 0.5, 0.05, 1, 3, 1).translate(0, 0.42, 0.13), named(context, 'cloak')),
    shapes.tint(new BoxGeometry(0.19, 0.17, 0.19).translate(head.x, head.y + 0.03, head.z), named(context, 'skin')),
    shapes.tint(new ConeGeometry(0.18, 0.24, 4).rotateY(Math.PI / 4).translate(head.x, head.y + 0.22, head.z), named(context, 'iron')),
    shapes.tint(new BoxGeometry(0.04, 0.2, 0.3).translate(head.x, head.y + 0.36, head.z), named(context, 'crest')),
    shapes.tint(new BoxGeometry(0.1, 0.3, 0.11, 1, 3, 1).translate(-0.18, 0.49, 0), context.palette.boss),
    shapes.tint(new BoxGeometry(0.1, 0.3, 0.11, 1, 3, 1).translate(0.18, 0.49, 0), context.palette.boss),
    shapes.tint(new BoxGeometry(0.12, 0.36, 0.13, 1, 3, 1).translate(-0.08, 0.18, 0), named(context, 'iron')),
    shapes.tint(new BoxGeometry(0.12, 0.36, 0.13, 1, 3, 1).translate(0.08, 0.18, 0), named(context, 'iron')),
    shapes.tint(new BoxGeometry(0.04, 1.2, 0.04).translate(hand.x, hand.y + 0.6, hand.z), named(context, 'barkPale')),
    shapes.tint(new BoxGeometry(0.3, 0.2, 0.03).translate(hand.x + 0.15, hand.y + 1.1, hand.z), named(context, 'crest')),
  ])
  shape.deleteAttribute('uv')
  figure.weigh(shape, commanding, 8)
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.75, flatShading: true })
  const stood = Array.from({ length: Math.max(1, capacity) }, () => {
    const one = figure.stand(shape, material, commanding)
    one.mesh.frustumCulled = false
    one.mesh.visible = false
    one.mesh.matrixAutoUpdate = false
    one.mesh.raycast = () => undefined
    group.add(one.mesh)
    return one
  })
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  // Whether each is hurling, and the tick he last began or left off
  const hurling = new Uint8Array(stood.length)
  const since = new Float64Array(stood.length).fill(-1e6)

  return {
    object: group,
    set(index, boss) {
      const one = stood[index]
      if (!one) return
      one.mesh.visible = boss.health > 0
      context.shape.frame(boss.s, boss.x, frame)
      one.mesh.matrix.copy(matrix.makeBasis(frame.across.multiplyScalar(captainSize), frame.up.multiplyScalar(captainSize), frame.along.multiplyScalar(-captainSize)).setPosition(frame.origin))
      one.mesh.matrixWorldNeedsUpdate = true
      const now = boss.attack >= 0 ? 1 : 0
      if (now !== hurling[index]) {
        hurling[index] = now
        since[index] = context.play.tick
      }
    },
    show(count) {
      group.visible = count > 0
    },
    update() {
      for (let index = 0; index < stood.length; index++) {
        const one = stood[index]
        if (!one.mesh.visible) continue
        const eased = smooth((context.play.tick + context.play.alpha - since[index]) / captainEase)
        const weight = hurling[index] ? eased : 1 - eased
        one.actions.stand.weight = 1 - weight
        one.actions.hurl.weight = weight
        one.pose(context.play.time)
      }
    },
    dispose() {
      for (const one of stood) one.dispose()
      shape.dispose()
      material.dispose()
    },
  }
}

// ───── Over the whole picture ─────

// The look's two nodes. The grade comes first, so that every tier draws it: the dawn's warmth, the corners a
// little darker, and the whole picture brightened only by the flash the rule allows. The shafts come second, at
// the tiers that draw two nodes and have a shadow map: three's own godrays, marched from the rig's camera
// through the sun's map, so that the light stands in the air between the trees' shadows
const pipeline: PipelineRecipe = {
  grade(context, _pass, before) {
    const off = screenUV.sub(0.5)
    const corners = float(1).sub(off.dot(off).mul(0.85)).clamp(0, 1)
    const flash = context.nodes.flash.mul(0.8).add(1)
    return vec4(before.rgb.mul(color(named(context, 'grade'))).mul(corners).mul(flash), before.a)
  },
  shafts(context, pass, before) {
    const sun = pass.sun
    // The scene's depth is handed on as one channel of its texture, and the godrays ask for the texture itself.
    // In a run at a tier with a map the sun casts from the take on, which is before the first picture is drawn.
    // With no level, on a card, nothing casts and there is no map to march through
    const depth = pass.depth instanceof SplitNode ? pass.depth.node : null
    if (context.level === null || context.quality.shadows !== 'map' || !(sun instanceof DirectionalLight) || !(depth instanceof TextureNode)) return before
    const rays = godrays(depth, pass.camera, sun)
    rays.raymarchSteps.value = 36
    rays.density.value = 1.5
    rays.maxDensity.value = 0.5
    rays.distanceAttenuation.value = 0
    return vec4(before.rgb.add(color(named(context, 'sunlight')).mul(rays.r).mul(0.4)), before.a)
  },
}

// ───── The variants ─────

// The look's own names, beside the palette's: the sky's two colours and the sun's glow in it; the mist; the
// three ridges; the three lights; the forest's colours; the army's; and the tint the grade lays over all of it
type Named = Partial<Palette> & Readonly<Record<string, string>>

// Dawn, the one recommended: gold light and rose mist under a clearing blue
const dawn: Named = {
  sky: '#8fa9c8',
  skyHigh: '#6f93c4',
  skyLow: '#f3c9a4',
  sunGlow: '#ffd08a',
  mist: '#d9c4b8',
  ridgeFar: '#b9a9b4',
  ridgeMid: '#94899f',
  ridgeNear: '#6d6a86',
  sunlight: '#ffd9a0',
  skylight: '#b9cdf2',
  groundlight: '#5b6a4c',
  ground: '#5a4a38',
  strip: '#b89a72',
  rut: '#7c6448',
  wall: '#6b5540',
  moss: '#4f6b3a',
  grass: '#6c7f3f',
  stone: '#8a8780',
  bark: '#4a3526',
  barkPale: '#9a7650',
  needles: '#4f8a58',
  needlesDark: '#356a4a',
  canvas: '#d8c9a8',
  ember: '#ff8a2e',
  unit: '#3fc4a8',
  hood: '#2c8f82',
  skin: '#e8c09a',
  threat: '#7a2f38',
  horn: '#d9cdb4',
  soldier: '#a03a35',
  sentry: '#7d4a8c',
  iron: '#5b5f6b',
  crest: '#f0b53a',
  cloak: '#3a1f2a',
  boss: '#b3323c',
  shot: '#ffb84d',
  rope: '#f1dfa2',
  gate: '#cdd9ee',
  blocker: '#8a6a48',
  setPiece: '#4a3526',
  remnant: '#75706c',
  text: '#fff6e2',
  gain: '#7dffa0',
  loss: '#ff7a6b',
  grade: '#fff4e2',
}
// A grey morning: the sun a pale disc behind a thick white mist, and the forest near black
const greyMorning: Named = {
  sky: '#aab4bd',
  skyHigh: '#8f9dab',
  skyLow: '#dfe3e2',
  sunGlow: '#f4f0dc',
  mist: '#d5dcdc',
  ridgeFar: '#bcc6c9',
  ridgeMid: '#98a5ab',
  ridgeNear: '#70808a',
  sunlight: '#f2eedc',
  skylight: '#c9d6e2',
  groundlight: '#38423c',
  ground: '#4c4a42',
  strip: '#a39a88',
  rut: '#6e675a',
  moss: '#42584a',
  grass: '#566b52',
  needles: '#2f5246',
  needlesDark: '#1c3a34',
  canvas: '#c9c7ba',
  ember: '#ff9a3a',
  unit: '#58d0c8',
  grade: '#eef4f6',
}
// A red sunrise: the sky burning over violet mist, and long amber light
const redSunrise: Named = {
  sky: '#7a5a78',
  skyHigh: '#4f4a7e',
  skyLow: '#ff9a62',
  sunGlow: '#ff7a3a',
  mist: '#b98a96',
  ridgeFar: '#a0728c',
  ridgeMid: '#77567c',
  ridgeNear: '#4f3d66',
  sunlight: '#ffb070',
  skylight: '#9a8fd0',
  groundlight: '#3a2f34',
  ground: '#4f3b34',
  strip: '#b08660',
  rut: '#75543c',
  moss: '#48563a',
  grass: '#66683a',
  needles: '#345a44',
  needlesDark: '#203f38',
  canvas: '#d9b89a',
  ember: '#ff6a1e',
  unit: '#4fd8b8',
  grade: '#ffeedd',
}

// The first is the one recommended. Each is the look in other colours: the same valley at another dawn
const variants: readonly Variant[] = [
  { id: 'dawn', palette: dawn },
  { id: 'grey', palette: greyMorning },
  { id: 'red', palette: redSunrise },
]

export default defineLook({
  id: 'greenwood',
  palette: dawn,
  // The road swings out round a spur of the hillside, back into a fold of it and out again to the valley's head,
  // climbing a little as it goes. It runs straight where the great tree stands, so that the tree falls along it
  strip: {
    kind: 'banked',
    bends: [
      { at: 24, length: 120, turn: 0.34, rise: 3 },
      { at: 160, length: 170, turn: -0.56, rise: -2.5 },
      { at: 300, length: 76, turn: 0.2, rise: 2 },
      { at: 446, length: 120, turn: 0.26, rise: 4 },
    ],
    lean: 5,
  },
  skins: {
    units,
    bodies: { sentry, soldier, horde },
    shots,
    gates,
    walls,
    blockers: { default: barricade, rope },
    setPieces: { tree: fallingTree },
    boss: captain,
    labels: { font: '700 Georgia, serif', size: 1.15, colours: { plain: '#fff6e2' } },
    sparks: {
      gate: { shape: 'ring', count: 24, life: 0.6, size: 2.6, colours: ['#fff6e2', '#ffd08a', '#7dffa0'] },
      break: { shape: 'burst', count: 26, life: 0.75, size: 2.6, colours: ['#fff6e2', '#9a7650', '#4a3526'] },
      collapse: { shape: 'burst', count: 72, life: 1.2, size: 11, colours: ['#fff6e2', '#9a7650', '#4f8a58'] },
    },
  },
  backdrop,
  light,
  ground,
  scenery,
  air,
  finale,
  tiles,
  pipeline,
  flash: { collapse: { seconds: 0.5, strength: 0.45 }, turn: { seconds: 0.4, strength: 0.3 }, critical: { seconds: 1, strength: 1, full: true } },
  variants,
})
