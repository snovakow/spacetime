import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js'
import { Fn, attribute, color, cos, float, hash as hashOf, instanceIndex, mix, mx_noise_float, mx_worley_noise_float, normalLocal, normalWorldGeometry, output, positionGeometry, positionView, screenUV, sin, smoothstep, uniform, uv, vec2, vec3, vec4, viewportSharedTexture } from 'three/tsl'
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DoubleSide, Group, HemisphereLight, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, MeshSSSNodeMaterial, MeshStandardNodeMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu'
import type { Node, NodeMaterial } from 'three/webgpu'
import type { BlockerState, GateState, WallState } from '../../../../../core/index.ts'
import { defineLook, hash, motion, shapes } from '../../../../../core/kit.ts'
import type { CrowdSkin, InstanceNodes, LookContext, Palette, Part, PipelineRecipe, PropSkin, StripFrame, Variant } from '../../../../../core/kit.ts'
import { tiles } from './tiles.ts'

// Splinter's look: the inside of a capillary, on the way to a wound. The vessel is a pipe of living wall that
// winds ahead, its cells a net of thin seams, and the light is behind it: it comes through the wall and through
// whatever stands in the stream, brightest far down the vessel, where everything dissolves into it. The mass
// keeps to a paler lane along the vessel's floor. Red cells tumble past along the walls and overhead, faster
// than the mass; plasma drifts as soft lights over the wall; and once a second the pulse comes through, and the
// whole vessel swells with it.
//
// The bacteria are sour green. One the antibodies have not marked is all spikes; a marked one is round, beaded
// with the antibodies that hold it, and glows. Past the clot the wall itself goes sour, since the wound is near,
// and at the vessel's end the splinter stands through the wall. At critical mass the wound clears.

// ───── The vessel's shape ─────

const turnWhole = Math.PI * 2

// The vessel's radius, from its floor to its middle line. The rig stands up to thirteen units over the floor,
// so the pipe is wider than that across
const radius = 10
// How far before the strip's start and past its end the vessel is laid, and how long a piece of its wall is
// along the strip, so that it follows the strip as it winds
const lead = 50
const tail = 60
const pieceLength = 3
// Where the wall goes sour, along the strip: just past the clot
const woundFrom = 430

// A colour of the look's own by its name, for the names the look adds to the palette
const named = (context: LookContext, name: string): string => context.palette[name] ?? '#ff00ff'

// A frame of the strip to be written into, one for each maker that needs one
const blankFrame = (): StripFrame => ({ origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() })

// The share of critical mass from which the wound begins to clear
const nearing = 0.95

// How far the wound has cleared, 0 to 1: nothing until the count is within a twentieth of critical mass, and all
// of it there. It is read from the count alone, so a held tick draws one picture, and a mass that grows by
// eating clears the wound over the ticks that takes, with no step in the picture's brightness
function cleared(context: LookContext): Node<'float'> {
  const critical = context.level?.play.stars[1] ?? Number.POSITIVE_INFINITY
  if (!Number.isFinite(critical)) return float(0)
  return smoothstep(critical * nearing, critical, context.nodes.count)
}

// ───── Light and haze ─────

// The far end of the vessel, and what shows of it wherever the wall does not stand: the light the vessel is lit
// by, whole straight ahead and deep red round it
const backdrop: Part = (context) => {
  const look = normalWorldGeometry
  const ahead = look.z.negate().max(0)
  const glow = mix(color(named(context, 'glowDeep')), color(named(context, 'glow')), ahead.pow(3))
  return { object: new Group(), background: vec4(glow, 1), dispose() {} }
}

// The light. What lights the vessel stands behind it: far down the strip from where the mass is, and a little
// under its floor, so that it comes through the wall and through every cell between it and the rig. A paler
// light from behind the rig's shoulder rounds what the mass and the bacteria are, and the wall's own red fills
// the rest. Both follow the vessel as it winds, by the strip's frame where the mass is, so the light is always
// behind what is looked at. No light is named as a sun: nothing in a vessel lit through its wall casts a shadow
const light: Part = (context) => {
  const group = new Group()
  const fill = new HemisphereLight(named(context, 'skylight'), named(context, 'groundlight'), 0.9)
  const behind = new DirectionalLight(named(context, 'backlight'), 2.4)
  const shoulder = new DirectionalLight(named(context, 'filllight'), 1.7)
  group.add(fill, behind, behind.target, shoulder, shoulder.target)
  const frame = blankFrame()
  const middle = new Vector3()
  const centre = context.play.centre
  function aim(): void {
    const alpha = context.play.alpha
    context.shape.frame(centre.lastS + (centre.s - centre.lastS) * alpha, 0, frame)
    middle.copy(frame.origin).addScaledVector(frame.up, radius)
    behind.target.position.copy(middle)
    behind.position.copy(middle).addScaledVector(frame.along, 60).addScaledVector(frame.up, -16)
    shoulder.target.position.copy(middle)
    shoulder.position.copy(middle).addScaledVector(frame.along, -30).addScaledVector(frame.up, 34)
  }
  aim()
  return {
    object: group,
    update: aim,
    dispose() {
      fill.dispose()
      behind.dispose()
      shoulder.dispose()
    },
  }
}

// ───── The wall ─────

// A sheet of the vessel's wall, its vertices at places on the strip: x round the wall, as a length from the
// floor's middle line, and z the place along it, counted backwards so that the sheet faces in. The columns are
// the places round the wall where its vertices stand
function sheet(columns: readonly number[], from: number, to: number, every: number): BufferGeometry {
  const stations = Math.max(2, Math.ceil((to - from) / every) + 1)
  const positions = new Float32Array(stations * columns.length * 3)
  const normals = new Float32Array(stations * columns.length * 3)
  for (let station = 0; station < stations; station++) {
    const s = from + ((to - from) * station) / (stations - 1)
    for (let column = 0; column < columns.length; column++) {
      const at = (station * columns.length + column) * 3
      positions[at] = columns[column]
      positions[at + 2] = -s
      normals[at + 1] = 1
    }
  }
  const corners: number[] = []
  for (let station = 0; station < stations - 1; station++) {
    for (let column = 0; column < columns.length - 1; column++) {
      const a = station * columns.length + column
      const b = a + 1
      const c = a + columns.length
      const d = c + 1
      corners.push(a, b, c, b, d, c)
    }
  }
  const made = new BufferGeometry()
  made.setAttribute('position', new BufferAttribute(positions, 3))
  made.setAttribute('normal', new BufferAttribute(normals, 3))
  made.setIndex(corners)
  return made
}

// Where the wall's columns stand, all the way round: a unit apart over the lane, close together over its lips,
// where the wall folds, and wider apart round the rest
function wallColumns(half: number): number[] {
  const edge = Math.PI * radius
  const right: number[] = []
  for (let x = 0; x < half - 0.5; x += 1) right.push(x)
  for (const off of [-0.15, 0.1, 0.3, 0.5, 0.8, 1.1, 1.6, 2.4, 3.5]) right.push(half + off)
  const rest = Math.max(1, Math.round((edge - half - 3.5) / 1.7))
  for (let place = 1; place <= rest; place++) right.push(half + 3.5 + ((edge - half - 3.5) * place) / rest)
  const left = right.slice(1).map((x) => -x)
  return [...left.reverse(), ...right]
}

// The ground: the vessel's wall, all the way round, laid along the strip in the vertex stage. It is lit from
// behind through its thickness, which is least along the seams between its cells, so the seams glow as a net.
// The lane the mass keeps to is paler, between two low lips. Round the rest the wall lies in soft folds, a slow
// wave goes down it, and it swells outward with the pulse; the lane stays where the rules have it. The plasma's
// lights drift over it, and past the clot it goes sour in patches, until the wound clears
const ground: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const half = play.strip.width / 2
  const material = new MeshSSSNodeMaterial({ roughness: 0.42 })
  const s = positionGeometry.z.negate()
  const x = positionGeometry.x
  const off = x.abs()
  const beat = context.nodes.flow.sub(1)

  material.positionNode = Fn(() => {
    const frame = context.shape.frameNode(s, x)
    normalLocal.assign(frame.up)
    const outside = smoothstep(half + 0.4, half + 3.5, off)
    const lip = smoothstep(half - 0.1, half + 0.3, off).mul(smoothstep(half + 0.3, half + 1.1, off).oneMinus())
    const folds = mx_noise_float(vec3(x.mul(0.22), s.mul(0.045), 0)).mul(0.9)
    const wave = sin(s.mul(0.09).sub(context.nodes.time.mul(4.2))).mul(0.12)
    const height = lip.mul(0.22).add(outside.mul(folds.add(wave).sub(beat.mul(1.6))))
    return frame.origin.add(frame.up.mul(height))
  })()

  // The wall's cells: long along the stream, each darker at its middle and thin along its seams
  const seams = smoothstep(0.34, 0.62, mx_worley_noise_float(vec2(x.mul(0.5), s.mul(0.18))))
  const grain = mx_noise_float(vec3(x.mul(2.3), s.mul(1.1), 7)).mul(0.1).add(1)
  const inLane = smoothstep(half - 0.25, half + 0.25, off).oneMinus()
  // The lips are drawn darker, as a fold's shadow is, so the lane's edge reads from far off
  const edge = smoothstep(half - 0.05, half + 0.3, off).mul(smoothstep(half + 0.3, half + 0.9, off).oneMinus())
  const tissue = mix(color(named(context, 'wallDeep')), color(context.palette.ground), seams.mul(0.62).add(0.38))
  const patches = mx_noise_float(vec3(x.mul(0.12), s.mul(0.05), 3)).mul(0.5).add(0.5).add(smoothstep(woundFrom + 110, woundFrom + 200, s).mul(0.35))
  const sour = smoothstep(woundFrom, woundFrom + 70, s).mul(smoothstep(0.35, 0.7, patches)).mul(cleared(context).oneMinus())
  material.colorNode = mix(mix(tissue, color(context.palette.strip), inLane.mul(0.8)), color(named(context, 'sour')), sour.mul(0.7)).mul(edge.mul(0.45).oneMinus()).mul(grain)

  const plasma = context.tiles.node('plasma', vec2(x.div(26), s.div(26)))
  material.emissiveNode = plasma.rgb.mul(plasma.a).mul(beat.mul(0.4).add(0.13)).mul(inLane.mul(0.6).oneMinus())

  material.thicknessColorNode = color(named(context, 'backlight')).mul(seams.mul(0.7).add(0.3)).mul(sour.mul(0.5).oneMinus())
  material.thicknessDistortionNode = float(0.3)
  material.thicknessAmbientNode = float(0.04)
  material.thicknessAttenuationNode = float(0.55)
  material.thicknessPowerNode = float(3)
  material.thicknessScaleNode = float(1.3)

  const shape = sheet(wallColumns(half), -lead, play.strip.length + tail, pieceLength)
  const mesh = new Mesh(shape, material)
  mesh.frustumCulled = false
  mesh.raycast = () => undefined
  group.add(mesh)
  return {
    object: group,
    dispose() {
      shape.dispose()
      material.dispose()
    },
  }
}

// ───── The stream ─────

// A red cell: a disc with a dimple in each face, a unit across
function redCell(): BufferGeometry {
  const ball = new SphereGeometry(0.5, 12, 6)
  const made = shapes.moved(ball, (at) => {
    const out = Math.hypot(at.x, at.z) / 0.5
    at.y *= 0.22 + 0.5 * out * out
  })
  ball.dispose()
  made.deleteAttribute('uv')
  return made
}

// A vertex's place turned about its own x, and about its own z
const spunX = (at: Node<'vec3'>, angle: Node<'float'>): Node<'vec3'> => vec3(at.x, at.y.mul(cos(angle)).sub(at.z.mul(sin(angle))), at.y.mul(sin(angle)).add(at.z.mul(cos(angle))))
const spunZ = (at: Node<'vec3'>, angle: Node<'float'>): Node<'vec3'> => vec3(at.x.mul(cos(angle)).sub(at.y.mul(sin(angle))), at.x.mul(sin(angle)).add(at.y.mul(cos(angle))), at.z)

// The red cells: how many at the full tier; how far behind the mass and ahead of it they are drawn, each coming
// round again from behind once it is past the far end; how fast the slowest and the fastest go down the vessel,
// in the strip's units a second, where the mass goes ten; how far round from the floor's middle line the nearest
// keeps, as a length past the lane's edge; and how wide a cell is
const stream = { count: 520, behind: 50, ahead: 210, slow: 14, fast: 25, clear: 2.6, size: 1.15 }

// What stands in the vessel: the red cells, and the splinter at its end. A red cell's whole course is worked
// out in the vertex stage from its own number and the game's time: where round the wall it keeps, how far off
// it, how fast it goes down the vessel's own line and how it tumbles. They keep to the walls and overhead, clear
// of the lane, and overtake the mass. Each is lit through its thickness, which is least at its dimple
const scenery: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  if (!play) return { object: group, dispose() {} }
  const half = play.strip.width / 2

  const count = Math.max(1, Math.floor(stream.count * Math.min(1, context.quality.scenery)))
  const cellShape = redCell()
  const cell = new MeshSSSNodeMaterial({ roughness: 0.5 })
  const span = stream.behind + stream.ahead
  const own = (which: number): Node<'float'> => hashOf(instanceIndex.mul(8).add(which))
  cell.positionNode = Fn(() => {
    const side = own(0).mul(2).sub(1)
    const round = side.sign().mul(mix(float((half + stream.clear) / radius), float(Math.PI), side.abs()))
    const off = mix(float(0.8), float(radius * 0.5), own(1).mul(own(1)))
    const pace = mix(float(stream.slow), float(stream.fast), own(2))
    const mass = context.nodes.centre.x
    const s = mass.add(own(3).mul(span).add(context.nodes.time.mul(pace)).sub(mass).div(span).fract().mul(span)).sub(stream.behind)
    const frame = context.shape.frameNode(s, round.mul(radius))
    const tumble = own(4).mul(turnWhole).add(context.nodes.time.mul(own(5).mul(1.2).add(0.4)))
    const tilt = own(5).mul(Math.PI)
    const size = mix(float(0.85), float(1.2), own(6)).mul(stream.size)
    const at = spunZ(spunX(positionGeometry, tumble), tilt).mul(size).toVar()
    const normal = spunZ(spunX(normalLocal, tumble), tilt).toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(off)).add(frame.across.mul(at.x)).add(frame.up.mul(at.y)).sub(frame.along.mul(at.z))
  })()
  cell.colorNode = color(named(context, 'cell')).mul(own(7).mul(0.4).add(0.75))
  const dimple = smoothstep(0.1, 0.9, vec2(positionGeometry.x, positionGeometry.z).length().mul(2)).oneMinus()
  cell.thicknessColorNode = color(named(context, 'cellGlow')).mul(dimple.mul(0.7).add(0.3))
  cell.thicknessDistortionNode = float(0.35)
  cell.thicknessAmbientNode = float(0.03)
  cell.thicknessAttenuationNode = float(0.9)
  cell.thicknessPowerNode = float(2.5)
  cell.thicknessScaleNode = float(2.2)
  const cells = new InstancedMesh(cellShape, cell, count)
  cells.frustumCulled = false
  cells.raycast = () => undefined
  group.add(cells)

  // The splinter: a shard of dark wood that comes in through the wall above the vessel's end and stands with
  // its point in the floor just past the nest, where the course ends
  const point = context.shape.place(play.strip.length + 9, 1.4, 0.2, new Vector3())
  const butt = context.shape.place(play.strip.length + 30, -16, -9, new Vector3())
  const long = point.distanceTo(butt)
  const shardShape = shapes.moved(new ConeGeometry(2.7, long, 7, 9).translate(0, long / 2, 0), (at, vertex) => {
    const drawn = hash.hash(vertex, hash.keys[2])
    at.x *= 0.8 + hash.part(drawn, 0) * 0.45
    at.z *= 0.8 + hash.part(drawn, 1) * 0.45
  })
  const shard = new MeshStandardNodeMaterial({ roughness: 0.95, flatShading: true })
  const grain = mx_noise_float(positionGeometry.mul(vec3(2.2, 0.16, 2.2))).mul(0.5).add(0.5)
  shard.colorNode = mix(color(named(context, 'splinter')), color(named(context, 'splinterPale')), grain)
  const splinter = new Mesh(shardShape, shard)
  // The cone's point is at its top, so its upright runs from the butt to the point
  splinter.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), point.clone().sub(butt).normalize())
  splinter.position.copy(butt)
  splinter.frustumCulled = false
  splinter.raycast = () => undefined
  group.add(splinter)

  return {
    object: group,
    dispose() {
      cellShape.dispose()
      cell.dispose()
      cells.dispose()
      shardShape.dispose()
      shard.dispose()
    },
  }
}

// ───── The air ─────

// The veils of plasma: how far apart they hang along the vessel, and how far a veil bends what is seen through
// it, as a share of the picture's width
const veils = { every: 34, bend: 0.006 }

// The air: the haze, and the plasma's shimmer. The haze is the light the vessel is lit by, which takes
// everything far down it, so the vessel's far end is light and nothing else; past the clot it is tinged sour,
// until the wound clears. The shimmer is veils of plasma that hang across the vessel: each shows what lies
// behind it, bent a little by a slow noise, so what is seen far down the vessel wavers as through moving water.
// A veil bends nothing at its middle or near the rig, and is not otherwise seen
const air: Part = (context) => {
  const group = new Group()
  const play = context.level?.play
  const far = positionView.z.negate()
  const thick = smoothstep(18, 130, far).pow(1.2).mul(0.9)
  const soured = smoothstep(0.6, 0.8, context.nodes.progress).mul(cleared(context).oneMinus()).mul(0.55)
  const haze = mix(color(named(context, 'haze')), color(named(context, 'sourHaze')), soured)
  const fog = vec4(mix(output.rgb, haze, thick), output.a)

  const made: { geometry: BufferGeometry; material: NodeMaterial; mesh: InstancedMesh }[] = []
  if (play) {
    const count = Math.max(1, Math.floor((play.strip.length + tail) / veils.every))
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })
    const from = uv().sub(0.5).mul(2)
    const out = from.length()
    const drift = context.nodes.time.mul(0.5)
    const waver = vec2(mx_noise_float(vec3(from.mul(3.1), drift)), mx_noise_float(vec3(from.mul(3.1).add(17), drift)))
    const strength = smoothstep(0.08, 0.5, out).mul(smoothstep(0.72, 0.98, out).oneMinus()).mul(smoothstep(3, 12, far)).mul(smoothstep(60, 120, far).oneMinus())
    material.backdropNode = viewportSharedTexture(screenUV.add(waver.mul(strength).mul(veils.bend)))
    material.opacityNode = strength
    const geometry = new CircleGeometry(1, 36)
    const mesh = new InstancedMesh(geometry, material, count)
    const frame = blankFrame()
    const matrix = new Matrix4()
    for (let index = 0; index < count; index++) {
      context.shape.frame((index + 0.5) * veils.every, 0, frame)
      frame.origin.addScaledVector(frame.up, radius)
      mesh.setMatrixAt(index, matrix.makeBasis(frame.across.multiplyScalar(radius), frame.up.multiplyScalar(radius), frame.along).setPosition(frame.origin))
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    mesh.renderOrder = -1
    made.push({ geometry, material, mesh })
    group.add(mesh)
  }
  return {
    object: group,
    fog,
    dispose() {
      for (const one of made) {
        one.geometry.dispose()
        one.material.dispose()
        one.mesh.dispose()
      }
    },
  }
}

// ───── The finale ─────

// The clean light: how far the halo about the mass reaches, how many rings run down the vessel ahead of it, how
// far each runs and how wide it is along the strip
const clean = { halo: 44, rings: 3, reach: 130, wide: 6 }

// The finale: the wound clears. As the count comes to critical mass a clean light spreads from the mass in
// rings over the wall about it, and rings of the same light run down the whole vessel ahead of it, one after
// another, all the way round. The wall's sour patches and the sour haze clear with it, which the ground and the
// air draw themselves
const finale: Part = (context) => {
  const critical = context.level?.play.stars[1] ?? Number.POSITIVE_INFINITY
  const group = new Group()
  const risen = cleared(context)
  const pale = color(named(context, 'heal')).mul(risen)
  const mass = context.nodes.centre

  const haloShape = new PlaneGeometry(1, 1, 28, 28).rotateX(-Math.PI / 2)
  const halo = new MeshStandardNodeMaterial({ color: '#000000', transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  halo.positionNode = Fn(() => {
    const frame = context.shape.frameNode(mass.x.sub(positionGeometry.z.mul(clean.halo)), mass.y.add(positionGeometry.x.mul(clean.halo)))
    normalLocal.assign(frame.up)
    return frame.origin.add(frame.up.mul(0.07))
  })()
  const out = uv().sub(0.5).length().mul(2)
  const rings = sin(out.mul(22).sub(context.nodes.time.mul(5))).mul(0.5).add(0.5)
  const spread = smoothstep(0.04, 0.3, out).mul(smoothstep(0.3, 1, out).oneMinus())
  halo.emissiveNode = pale.mul(rings).mul(spread).mul(0.9)
  halo.opacityNode = rings.mul(spread).mul(risen).mul(0.6)

  const bandShape = new PlaneGeometry(turnWhole * radius, 1, 48, 1).rotateX(-Math.PI / 2)
  const band = new MeshStandardNodeMaterial({ color: '#000000', transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
  const lap = context.nodes.time.mul(0.45).add(float(instanceIndex).div(clean.rings)).fract()
  band.positionNode = Fn(() => {
    const frame = context.shape.frameNode(mass.x.add(lap.mul(clean.reach)).sub(positionGeometry.z.mul(clean.wide)), positionGeometry.x)
    normalLocal.assign(frame.up)
    return frame.origin.add(frame.up.mul(0.1))
  })()
  const shown = sin(uv().y.mul(Math.PI)).mul(smoothstep(0, 0.12, lap)).mul(smoothstep(0.55, 1, lap).oneMinus())
  band.emissiveNode = pale.mul(shown).mul(0.8)
  band.opacityNode = shown.mul(risen).mul(0.55)
  const bands = new InstancedMesh(bandShape, band, clean.rings)

  group.add(new Mesh(haloShape, halo), bands)
  group.traverse((object) => {
    object.frustumCulled = false
    object.raycast = () => undefined
  })
  group.visible = false
  return {
    object: group,
    update() {
      group.visible = context.play.count > critical * nearing
    },
    dispose() {
      haloShape.dispose()
      halo.dispose()
      bandShape.dispose()
      band.dispose()
      bands.dispose()
    },
  }
}

// ───── The crowds ─────

// A unit of the mass: a white cell, pale and wet, its dark nucleus in lobes under its skin. It creeps: near the
// rig it stretches out and draws in again, and it stands larger by its rank. It glows a little of itself, so
// that the mass reads against the red of the vessel
const whiteCell = (): BufferGeometry => {
  const made = new IcosahedronGeometry(0.2, 2).scale(1, 0.94, 1).translate(0, 0.19, 0)
  made.deleteAttribute('uv')
  return made
}
const units: CrowdSkin = {
  near(context) {
    const material = new MeshStandardNodeMaterial({ roughness: 0.32 })
    const lobes = smoothstep(0.12, 0.3, mx_noise_float(positionGeometry.mul(8.5))).mul(smoothstep(0.1, 0.16, positionGeometry.y)).mul(smoothstep(0.3, 0.36, positionGeometry.y).oneMinus())
    material.colorNode = mix(color(context.palette.unit), color(named(context, 'nucleus')), lobes.mul(0.8))
    material.emissiveNode = color(context.palette.unit).mul(lobes.oneMinus()).mul(0.14)
    return { geometry: whiteCell(), material }
  },
  middle(context) {
    const material = new MeshStandardNodeMaterial({ color: context.palette.unit, roughness: 0.5, flatShading: true })
    material.emissiveNode = color(context.palette.unit).mul(0.14)
    return { geometry: new IcosahedronGeometry(0.2, 0).translate(0, 0.19, 0), material }
  },
  motion: motion.chain(motion.ranked(0.45), motion.bob(0.05, 1.8)),
  poses() {
    const rest = whiteCell()
    const made = [
      shapes.moved(rest, (at) => {
        at.y *= 0.8
        at.x *= 1.1
        at.z = at.z * 1.22 - 0.03
      }),
      shapes.moved(rest, (at) => {
        at.y *= 1.14
        at.x *= 0.93
        at.z *= 0.9
      }),
    ]
    rest.dispose()
    return made
  },
}

// The twelve ways out of a ball that lie evenly round it, and the way up
const ways: readonly Vector3[] = (() => {
  const long = (1 + Math.sqrt(5)) / 2
  const all: readonly (readonly [number, number, number])[] = [
    [-1, long, 0],
    [1, long, 0],
    [0, 1, long],
    [0, 1, -long],
    [long, 0, 1],
    [long, 0, -1],
    [-long, 0, 1],
    [-long, 0, -1],
    [0, -1, long],
    [0, -1, -long],
    [-1, -long, 0],
    [1, -long, 0],
  ]
  return all.map(([x, y, z]) => new Vector3(x, y, z).normalize())
})()
const upright = new Vector3(0, 1, 0)
const turning = new Quaternion()

// One lobe of a bacterium: where its middle is and how wide it is
type Lobe = readonly [x: number, y: number, z: number, size: number]

// A bacterium the antibodies have not marked: each lobe a ball cut in flat faces, with a spike out of it every
// way that does not point into the wall, long and dark, so that the whole of it bristles
function bristled(context: LookContext, lobes: readonly Lobe[], reach: number): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (const [x, y, z, size] of lobes) {
    parts.push(shapes.tint(new IcosahedronGeometry(size, 1).translate(x, y, z), context.palette.threat))
    for (const way of ways) {
      if (way.y < -0.3) continue
      const spike = new ConeGeometry(size * 0.3, size * reach, 4).translate(0, (size * reach) / 2, 0)
      spike.applyQuaternion(turning.setFromUnitVectors(upright, way))
      parts.push(shapes.tint(spike.translate(x + way.x * size * 0.8, y + way.y * size * 0.8, z + way.z * size * 0.8), named(context, 'spike')))
    }
  }
  const made = shapes.join(parts)
  made.deleteAttribute('uv')
  return made
}

// A marked one: each lobe a smooth ball, beaded with the antibodies that have hold of it, which are pale and
// round and lie close on its skin, so that its outline stays round
function beaded(context: LookContext, lobes: readonly Lobe[]): BufferGeometry {
  const parts: BufferGeometry[] = []
  for (const [x, y, z, size] of lobes) {
    parts.push(shapes.tint(new SphereGeometry(size, 12, 9).translate(x, y, z), context.palette.prey))
    for (let place = 0; place < ways.length; place += 2) {
      const way = ways[place]
      if (way.y < -0.3) continue
      parts.push(shapes.tint(new SphereGeometry(size * 0.2, 6, 4).translate(x + way.x * size * 0.94, y + way.y * size * 0.94, z + way.z * size * 0.94), named(context, 'bead')))
    }
  }
  const made = shapes.join(parts)
  made.deleteAttribute('uv')
  return made
}

// What a threat is painted with, all flat faces, and what prey is: smooth, and glowing on its own slow beat,
// so that what may be eaten is the brightest thing in the vessel
const flat = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7, flatShading: true })
function glowing(context: LookContext, instance: InstanceNodes): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.38 })
  material.emissiveNode = color(named(context, 'preyGlow')).mul(sin(context.nodes.time.mul(3.2).add(instance.phase.mul(turnWhole))).mul(0.1).add(0.34))
  return material
}

// The simpler forms, for the middle band: a threat is a spiked star of eight faces, prey a ball
const starFar = (context: LookContext, size: number): BufferGeometry => {
  const made = shapes.tint(new OctahedronGeometry(size * 1.9, 0).translate(0, size * 1.3, 0), context.palette.threat)
  made.deleteAttribute('uv')
  return made
}
const ballFar = (context: LookContext, size: number): BufferGeometry => {
  const made = shapes.tint(new SphereGeometry(size * 1.05, 7, 5).translate(0, size, 0), context.palette.prey)
  made.deleteAttribute('uv')
  return made
}

// A bacterium that grows where it stands, by its lobes: a threat as it is, and prey once it is marked. It
// throbs, each on its own beat
function colony(lobes: readonly Lobe[], reach: number, rate: number): CrowdSkin {
  const size = lobes.reduce((most, lobe) => Math.max(most, lobe[3]), 0)
  return {
    near: (context) => ({ geometry: bristled(context, lobes, reach), material: flat() }),
    middle: (context) => ({ geometry: starFar(context, size), material: flat() }),
    motion: motion.throb(0.06, rate),
    marked: {
      near: (context, instance) => ({ geometry: beaded(context, lobes), material: glowing(context, instance) }),
      middle: (context, instance) => ({ geometry: ballFar(context, size), material: glowing(context, instance) }),
      motion: motion.throb(0.06, rate),
    },
  }
}

// A germ is one ball; a bloom is two that have not yet parted; the nest's are large, and their spikes long
const germ = colony([[0, 0.2, 0, 0.19]], 1.05, 1.3)
const bloom = colony(
  [
    [-0.13, 0.2, 0.02, 0.17],
    [0.13, 0.2, -0.02, 0.17],
  ],
  1,
  1.1,
)
const nest = colony([[0, 0.27, 0, 0.26]], 1.35, 0.9)

// A swimmer: a rod that lies along the vessel, its whip behind it, and comes up the stream at the mass with a
// wriggle. Unmarked it has a sharp snout and spines down its back; marked it is smooth and beaded
function rod(context: LookContext, marked: boolean): BufferGeometry {
  const body = marked ? context.palette.prey : context.palette.threat
  const parts: BufferGeometry[] = [
    shapes.tint(new CapsuleGeometry(0.1, 0.26, 3, marked ? 10 : 6).rotateX(Math.PI / 2).translate(0, 0.15, 0), body),
    shapes.tint(new CylinderGeometry(0.035, 0.008, 0.42, 4).rotateX(Math.PI / 2).translate(0, 0.15, -0.42), named(context, marked ? 'bead' : 'spike')),
  ]
  if (marked) {
    for (const [x, y, z] of [[0, 0.25, 0.1], [0.08, 0.22, -0.02], [-0.08, 0.22, -0.02], [0, 0.25, -0.12]]) parts.push(shapes.tint(new SphereGeometry(0.04, 6, 4).translate(x, y, z), named(context, 'bead')))
  } else {
    parts.push(shapes.tint(new ConeGeometry(0.085, 0.26, 4).rotateX(Math.PI / 2).translate(0, 0.15, 0.33), named(context, 'spike')))
    for (const [x, z, lean] of [[0, 0.1, 0], [0.07, 0, -0.7], [-0.07, 0, 0.7], [0, -0.1, 0], [0.07, -0.16, -0.7], [-0.07, -0.16, 0.7]]) {
      parts.push(shapes.tint(new ConeGeometry(0.04, 0.24, 4).translate(0, 0.12, 0).rotateZ(lean).translate(x, 0.21, z), named(context, 'spike')))
    }
  }
  const made = shapes.join(parts)
  made.deleteAttribute('uv')
  return made
}
const swimmer: CrowdSkin = {
  near: (context) => ({ geometry: rod(context, false), material: flat() }),
  middle: (context) => ({ geometry: starFar(context, 0.15), material: flat() }),
  motion: motion.sway(0.16, 1.7),
  marked: {
    near: (context, instance) => ({ geometry: rod(context, true), material: glowing(context, instance) }),
    middle: (context, instance) => ({ geometry: ballFar(context, 0.15), material: glowing(context, instance) }),
    motion: motion.sway(0.16, 1.7),
  },
}

// ───── The props ─────

// What a gate's label says of the count, by its first sign
const toneOf = (label: string): 'plain' | 'gain' | 'loss' => {
  const sign = label.charAt(0)
  return sign === '+' || sign === '×' ? 'gain' : sign === '−' || sign === '-' || sign === '÷' ? 'loss' : 'plain'
}

// How tall a gate stands
const gateHeight = 2.7

// A gate is a valve: an arch of the vessel's own tissue across its width, with a film of plasma stretched in
// it, in the colour of what its label says of the count: greyed while the gate is sealed, and gone once it is
// taken
const gates: PropSkin<GateState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const group = new Group()
  const archShape = new TorusGeometry(0.5, 0.03, 6, 22, Math.PI)
  const archMaterial = new MeshStandardNodeMaterial({ color: context.palette.gate, roughness: 0.4 })
  archMaterial.emissiveNode = color(context.palette.gate).mul(0.12)
  const arches = new InstancedMesh(archShape, archMaterial, room)
  const filmShape = new CircleGeometry(0.5, 22, 0, Math.PI)
  const filmMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  filmMaterial.opacityNode = sin(context.nodes.time.mul(2.4).add(positionGeometry.y.mul(9)).add(positionGeometry.x.mul(5))).mul(0.08).add(0.4)
  const films = new InstancedMesh(filmShape, filmMaterial, room)
  for (const mesh of [arches, films]) {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    group.add(mesh)
  }

  const tones = { plain: new Color(context.palette.gate), gain: new Color(context.palette.gain), loss: new Color(context.palette.loss) }
  const sealed = new Color(context.palette.remnant)
  const frame = blankFrame()
  const matrix = new Matrix4()
  const gone = new Matrix4().makeScale(0, 0, 0)
  const level = context.level?.play.gates
  // What was last written of each gate, so that one that has not changed is not sent again
  const written = new Float64Array(room * 3).fill(Number.NaN)

  return {
    object: group,
    set(index, gate) {
      const flags = (gate.taken ? 1 : 0) + (gate.sealed ? 2 : 0)
      if (written[index * 3] === gate.s && written[index * 3 + 1] === gate.x && written[index * 3 + 2] === flags) return
      written[index * 3] = gate.s
      written[index * 3 + 1] = gate.x
      written[index * 3 + 2] = flags
      const width = level?.[index]?.width ?? 1
      // The arch and the film are each a half round, a half tall, so the same frame stands both
      context.shape.frame(gate.s, gate.x, frame)
      matrix.makeBasis(frame.across.multiplyScalar(width), frame.up.multiplyScalar(gateHeight * 2), frame.along.negate()).setPosition(frame.origin)
      arches.setMatrixAt(index, matrix)
      films.setMatrixAt(index, gate.taken ? gone : matrix)
      films.setColorAt(index, gate.sealed ? sealed : tones[toneOf(gate.label)])
      arches.instanceMatrix.needsUpdate = true
      films.instanceMatrix.needsUpdate = true
      if (films.instanceColor) films.instanceColor.needsUpdate = true
    },
    show(count) {
      arches.count = count
      films.count = count
    },
    dispose() {
      archShape.dispose()
      archMaterial.dispose()
      filmShape.dispose()
      filmMaterial.dispose()
      arches.dispose()
      films.dispose()
    },
  }
}

// How wide a fold of the wall is at its foot, how tall it stands, and how many pieces its length is cut into
const fold = { width: 0.56, height: 0.9, pieces: 28 }

// A wall is a fold of the vessel's own wall, where the vessel forks: a ridge of tissue down the strip from where
// the wall starts to where it ends, thin at its top, laid along the strip in the vertex stage. An open wall has
// none
const walls: PropSkin<WallState> = (context, capacity) => {
  const data = context.level?.play.strip.walls ?? []
  // Four numbers a wall: where it starts and ends along the strip, where it runs across it, and whether it is
  // drawn
  const spans = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4)
  const shape = new BoxGeometry(fold.width, fold.height, 1, 2, 3, fold.pieces).translate(0, fold.height / 2, 0)
  shape.setAttribute('wallSpan', spans)
  const material = new MeshStandardNodeMaterial({ color: context.palette.wall, roughness: 0.45 })
  const span = attribute('wallSpan', 'vec4')
  const up = positionGeometry.y.div(fold.height)
  material.positionNode = Fn(() => {
    // The box runs from its own z of a half, at the wall's start, to minus a half at its end, and narrows to a
    // third of its width at its top. It rises out of the floor over its first units and sinks into it again
    // over its last, so that neither end stands up as a post
    const through = positionGeometry.z.negate().add(0.5)
    const run = span.y.sub(span.x)
    const risen = smoothstep(0, 5, through.mul(run)).mul(smoothstep(0, 5, through.oneMinus().mul(run)))
    const frame = context.shape.frameNode(mix(span.x, span.y, through), span.z.add(positionGeometry.x.mul(span.w).mul(up.mul(0.67).oneMinus())))
    const normal = normalLocal.toVar()
    normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
    return frame.origin.add(frame.up.mul(positionGeometry.y.mul(span.w).mul(risen)))
  })()
  // The light shows through it where it is thin
  material.emissiveNode = color(named(context, 'backlight')).mul(smoothstep(0.3, 1, up)).mul(0.22)
  const mesh = new Mesh(shape, material)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined

  return {
    object: mesh,
    set(index, wall) {
      const one = data[index]
      const shown = wall.open ? 0 : 1
      // Sent only when it opens or shuts: a wall's place is its level's, and does not change
      if (!one || (spans.getW(index) === shown && spans.getY(index) === one.s[1])) return
      spans.setXYZW(index, one.s[0], one.s[1], one.x, shown)
      spans.needsUpdate = true
    },
    show(count) {
      mesh.count = count
    },
    dispose() {
      shape.dispose()
      material.dispose()
    },
  }
}

// A clot: how many red cells are caught in it while it is whole, and how many threads of fibrin hold them
const clotted = { cells: 22, threads: 9 }

// A blocker is a clot: red cells caught fast in threads of fibrin, right across its width. A cell comes away for
// each share of its count that the mass pays, here and there along it, and the threads wear thin; broken, there
// is nothing left of it
const clot: PropSkin<BlockerState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const group = new Group()
  const cellShape = redCell()
  const cellMaterial = new MeshStandardNodeMaterial({ color: named(context, 'clot'), roughness: 0.6 })
  const cells = new InstancedMesh(cellShape, cellMaterial, room * clotted.cells)
  const threadShape = new CylinderGeometry(1, 1, 1, 5).rotateZ(Math.PI / 2)
  const threadMaterial = new MeshStandardNodeMaterial({ color: named(context, 'fibrin'), roughness: 0.7 })
  const threads = new InstancedMesh(threadShape, threadMaterial, room * clotted.threads)
  const matrix = new Matrix4()
  matrix.makeScale(0, 0, 0)
  for (const mesh of [cells, threads]) {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => undefined
    for (let place = 0; place < mesh.instanceMatrix.count; place++) mesh.setMatrixAt(place, matrix)
    group.add(mesh)
  }
  const blockers = context.level?.play.blockers
  const frame = blankFrame()
  const from = new Vector3()
  const to = new Vector3()
  const way = new Vector3()
  const side = new Vector3()
  const lift = new Vector3()
  const tipped = new Quaternion()
  const size = new Vector3()
  // What was last written of each: where it stands, and the share of its count that is left, or -1 broken
  const written = new Float64Array(room * 3).fill(Number.NaN)

  function lay(index: number, s: number, x: number, share: number): void {
    if (written[index * 3] === s && written[index * 3 + 1] === x && written[index * 3 + 2] === share) return
    written[index * 3] = s
    written[index * 3 + 1] = x
    written[index * 3 + 2] = share
    const width = blockers?.[index]?.width ?? 1
    const left = share < 0 ? 0 : Math.max(1, Math.ceil(share * clotted.cells))
    for (let cell = 0; cell < clotted.cells; cell++) {
      const drawn = hash.hash(hash.seeded(cell, index), hash.keys[3])
      // The cells come away in an order of their own, so the clot thins all along and not from one end
      const shown = (cell * 7) % clotted.cells < left ? 1 : 0
      context.shape.frame(s + (hash.part(drawn, 0) - 0.5) * 0.7, x + ((cell + 0.5) / clotted.cells - 0.5) * width, frame)
      frame.origin.addScaledVector(frame.up, 0.3 + hash.part(drawn, 1) * 1.05)
      matrix.makeBasis(frame.across, frame.up, frame.along.negate())
      tipped.setFromRotationMatrix(matrix).multiply(turning.setFromAxisAngle(upright, hash.part(drawn, 2) * turnWhole)).multiply(turning.setFromAxisAngle(side.set(1, 0, 0), (hash.part(drawn, 3) - 0.5) * 2.4))
      cells.setMatrixAt(index * clotted.cells + cell, matrix.compose(frame.origin, tipped, size.setScalar(shown * (0.75 + hash.part(drawn, 4) * 0.4))))
    }
    // A thread runs from one place over the floor to another across the clot, as thick as the share left
    const thick = share < 0 ? 0 : 0.025 + 0.035 * share
    for (let thread = 0; thread < clotted.threads; thread++) {
      const drawn = hash.hash(hash.seeded(thread, index + 7), hash.keys[4])
      context.shape.place(s + (hash.part(drawn, 0) - 0.5) * 0.8, x - width / 2 + hash.part(drawn, 1) * width * 0.3, 0.1 + hash.part(drawn, 2) * 1.3, from)
      context.shape.place(s + (hash.part(drawn, 3) - 0.5) * 0.8, x + width / 2 - hash.part(drawn, 4) * width * 0.3, 0.1 + hash.part(drawn, 5) * 1.3, to)
      way.subVectors(to, from)
      const long = way.length()
      way.divideScalar(long)
      context.shape.frame(s, x, frame)
      side.crossVectors(way, frame.up).normalize()
      lift.crossVectors(side, way).normalize()
      threads.setMatrixAt(index * clotted.threads + thread, matrix.makeBasis(way.multiplyScalar(long), lift.multiplyScalar(thick), side.multiplyScalar(thick)).setPosition(from.add(to).multiplyScalar(0.5)))
    }
    cells.instanceMatrix.needsUpdate = true
    threads.instanceMatrix.needsUpdate = true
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
      cells.count = count * clotted.cells
      threads.count = count * clotted.threads
    },
    dispose() {
      cellShape.dispose()
      cellMaterial.dispose()
      threadShape.dispose()
      threadMaterial.dispose()
      cells.dispose()
      threads.dispose()
    },
  }
}

// ───── Over the whole picture ─────

// How deep the picture stays sharp to either side of the mass, in the strip's units, and how wide what lies
// outside that is spread
const focus = { deep: 50, spread: 1.6 }

// The look's two nodes. The grade comes first, so that every tier draws it: the vessel's warmth, the corners a
// little darker, and the whole picture brightened only by the flash the rule allows. The focus comes second, at
// the full tier alone, since it is a pass over the whole picture: three's own depth of field, focused on the
// mass wherever it stands from the rig, so that the red cells that pass the lens and the vessel's far end go
// soft and the mass and what it is about to meet stay sharp
const pipeline: PipelineRecipe = {
  grade(context, _pass, before) {
    const off = screenUV.sub(0.5)
    const corners = float(1).sub(off.dot(off).mul(0.9)).clamp(0, 1)
    const flash = context.nodes.flash.mul(0.8).add(1)
    return vec4(before.rgb.mul(color(named(context, 'grade'))).mul(corners).mul(flash), before.a)
  },
  focus(context, pass, before) {
    // On a card there is no mass to focus on
    if (context.tier !== 'full' || context.level === null) return before
    const centre = context.play.centre
    const at = new Vector3()
    const distance = uniform(12).onFrameUpdate(() => {
      const alpha = context.play.alpha
      context.shape.place(centre.lastS + (centre.s - centre.lastS) * alpha, centre.lastX + (centre.x - centre.lastX) * alpha, 0, at)
      return -at.applyMatrix4(pass.camera.matrixWorldInverse).z
    })
    return dof(before, pass.viewZ, distance, focus.deep, focus.spread)
  },
}

// ───── The variants ─────

// The look's own names, beside the palette's: the light at the vessel's far end and the red round it; the
// wall's deep colour; the three lights; the haze, and the sour haze by the wound; the plasma's three lights; a
// red cell and the light through it; a white cell's nucleus; the bacteria's spikes, beads and glow; the sour
// wall; the clot and its fibrin; the splinter; the clean light; and the tint the grade lays over all of it
type Named = Partial<Palette> & Readonly<Record<string, string>>

// A vein, the one recommended: deep crimson lit through with amber and rose
const vein: Named = {
  sky: '#3a0a0e',
  glow: '#ffc49a',
  glowDeep: '#5a0c12',
  ground: '#8f2229',
  wallDeep: '#3c0a10',
  strip: '#dc8e80',
  wall: '#cf6a66',
  backlight: '#ff9a62',
  filllight: '#ffe9dc',
  skylight: '#ffb4a2',
  groundlight: '#4a0d14',
  haze: '#f59a72',
  sourHaze: '#a9ad45',
  plasmaWarm: '#ffb47c',
  plasmaPale: '#ffe4c8',
  plasmaRose: '#ff8492',
  cell: '#c9161e',
  cellGlow: '#ff5c3c',
  unit: '#f1efff',
  nucleus: '#6a4eaa',
  prey: '#c6ee5c',
  preyGlow: '#b4ff48',
  bead: '#fff4c8',
  threat: '#62801e',
  spike: '#26360a',
  sour: '#7f982c',
  clot: '#5c0b14',
  fibrin: '#e9cb8e',
  blocker: '#5c0b14',
  splinter: '#2b1a10',
  splinterPale: '#6b4b2d',
  heal: '#fff2cc',
  gate: '#f6dcd4',
  remnant: '#7a6466',
  text: '#fff5ef',
  gain: '#8dffb0',
  loss: '#ff6f61',
  grade: '#fff1ea',
}
// An artery: brighter and hotter, scarlet under a gold light
const artery: Named = {
  sky: '#4a1206',
  glow: '#ffe2a0',
  glowDeep: '#7a1a08',
  ground: '#d64a2c',
  wallDeep: '#7a1c10',
  strip: '#f2b08a',
  wall: '#e8825a',
  backlight: '#ffc060',
  filllight: '#fff1d6',
  skylight: '#ffc89a',
  groundlight: '#5a1608',
  haze: '#ffc070',
  sourHaze: '#b4b440',
  plasmaWarm: '#ffd07a',
  plasmaPale: '#fff0c8',
  plasmaRose: '#ff9a6a',
  cell: '#e0301c',
  cellGlow: '#ff8a30',
  unit: '#fbf6ee',
  nucleus: '#7a4a9a',
  clot: '#6a1408',
  blocker: '#6a1408',
  heal: '#fff6d6',
  gate: '#ffe6c8',
  grade: '#fff4e2',
}
// A stained slide: the vessel in the violet and rose of a smear under a lamp, its light cool
const stained: Named = {
  sky: '#1e1034',
  glow: '#e9defc',
  glowDeep: '#3a1c5e',
  ground: '#b45a9e',
  wallDeep: '#4e2468',
  strip: '#e3b4d8',
  wall: '#c88ac8',
  backlight: '#d8b8ff',
  filllight: '#f4ecff',
  skylight: '#d6c0f4',
  groundlight: '#2c1644',
  haze: '#d6bcf0',
  sourHaze: '#a4b25a',
  plasmaWarm: '#e8c4ff',
  plasmaPale: '#f6ecff',
  plasmaRose: '#ff9ac8',
  cell: '#e04a86',
  cellGlow: '#ff8ac0',
  unit: '#fbfbff',
  nucleus: '#3c2a8c',
  clot: '#5a1444',
  blocker: '#5a1444',
  heal: '#f2f0ff',
  gate: '#f0e0f8',
  grade: '#f6f0ff',
}

// The first is the one recommended. Each is the look in other colours: the same vessel in another light. The
// bacteria are sour green in all three
const variants: readonly Variant[] = [
  { id: 'vein', palette: vein },
  { id: 'artery', palette: artery },
  { id: 'stained', palette: stained },
]

export default defineLook({
  id: 'splinter',
  palette: vein,
  // The vessel winds: to the right and down a little, back to the left and up through the first fork, to the
  // right again, and out to the left on the way to the wound
  strip: {
    kind: 'tube',
    radius,
    bends: [
      { at: 30, length: 130, turn: 0.42, rise: -3 },
      { at: 180, length: 150, turn: -0.6, rise: 4 },
      { at: 340, length: 110, turn: 0.38, rise: -2 },
      { at: 455, length: 150, turn: -0.3, rise: 3 },
    ],
  },
  skins: {
    units,
    bodies: { germ, bloom, swimmer, nest },
    gates,
    walls,
    blockers: { default: clot },
    labels: { font: '700 "Trebuchet MS", "Helvetica Neue", sans-serif', size: 1.15, colours: { plain: '#fff5ef' } },
    sparks: {
      gate: { shape: 'ring', count: 24, life: 0.6, size: 2.6, colours: ['#fff5ef', '#ffc49a', '#8dffb0'] },
      pickup: { shape: 'burst', count: 5, life: 0.4, size: 0.9, colours: ['#fff4c8', '#b4ff48', '#62801e'] },
      kill: { shape: 'remnant', life: 0.7, size: 0.3, colours: ['#c6ee5c', '#7a6466'] },
      break: { shape: 'burst', count: 30, life: 0.8, size: 3, colours: ['#fff5ef', '#c9161e', '#5c0b14'] },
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
  flash: { break: { seconds: 0.4, strength: 0.3 }, critical: { seconds: 1, strength: 1, full: true } },
  variants,
})
