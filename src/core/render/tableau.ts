import { Fn, attribute, cameraWorldMatrix, mix, normalLocal, positionGeometry, positionLocal, uniform, vec4 } from 'three/tsl'
import { Box3, DynamicDrawUsage, Group, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector3 } from 'three/webgpu'
import type { BufferGeometry, NodeMaterial } from 'three/webgpu'
import type { SequencePlay } from '../game/sequence.ts'
import { ranks } from '../rules/formation.ts'
import { longAgo } from '../rules/world.ts'
import { plainUnits } from './crowd/plain.ts'
import type { CrowdShape, CrowdSkin, InstanceNodes } from './crowd/skin.ts'
import type { DrawCounts } from './stage.ts'
import type { MakeDrawer } from './drawer.ts'
import type { LookContext } from './look.ts'
import { eyeOf, meet, reach } from './middle.ts'
import type { Eye } from './middle.ts'
import type { StripFrame, StripShape } from './strip/shape.ts'

// The tableau's drawer draws the small picture a passage or an ending asks for while no level is in play: nothing,
// one unit, or a mass of them, pulled back, spread and dimmed as the sequence's tableau says at the instant drawn.
// It reads the tableau alone, and keeps no time of its own, so a held tick draws one picture. The units wear the
// look's own skin for them, or the plain one, in a round disc, one unit at its middle and each further out on a
// golden turn, so that a mass of any count stands even and a spreading mass keeps its shape. A count past what is
// drawn is drawn by rank, as a level's is: ten units merged into one of the next rank, which the skin draws larger.
// The dim is a shade over the whole picture, drawn last of all, whose glow is shaded with it.
//
// The picture stands at the middle of the screen, where the page draws its frames and under which it writes its
// words. Its point is where the rig's middle line of sight meets the strip, read at each frame from the camera the
// rig has just posed and from the strip's shape, and the picture is scaled about it as it is pulled back: the
// middle unit stands with its own middle on that line, its foot on the strip a little nearer the rig, at every
// size. A unit that stands alone stands still, as the skin's shape is at rest, since a hop would carry its middle
// off the line; the units of a mass move as the skin moves them. A mass too wide for the picture stands closer
// together, so that it is seen whole and gathers onto that point as it closes, each unit at the size it would be

// The floats a row takes in the buffer, as the crowd drawer lays them out: where it stood and where it stands, s
// and x each; its phase, its strength, its type and one to spare; and its four numbers of state
const stride = 12
// The most units drawn, as many as a level's near band holds
const capacity = 1500
// The ranks a count is drawn in
const rankCount = 6
// How far apart the units of the mass stand, on the strip's own measure, at a spread of 1, where the picture has room
const spacing = 0.42
// The directions round the middle unit a mass's rim is read in, to keep it inside the picture
const rimDirections = 32
// A golden turn, in radians: each unit stands this far round from the last
const golden = Math.PI * (3 - Math.sqrt(5))
// The share of a turn each unit's phase of motion stands from the last's, so that neighbours move out of step
const phaseStep = 0.6180339887

// The rows as the renderer holds them, with the one range that is sent, kept for good: three empties a buffer's
// list of ranges after every sending, which would have a range made anew at every step
class Rows extends InstancedInterleavedBuffer {
  readonly data: Float32Array
  readonly sent = { start: 0, count: 0 }
  constructor() {
    const data = new Float32Array(capacity * stride)
    super(data, stride)
    this.data = data
    this.setUsage(DynamicDrawUsage)
    this.updateRanges.push(this.sent)
  }
  override clearUpdateRanges(): void {}
}

// Where each number the drawer keeps from one frame to the next stands in its array: what the placing was last
// worked out from, the camera's place and the way it looks, the tangents of its view, how far the picture is pulled
// back and how many rows stand; the middle height of the unit's shape at rest, in its own measure; and the
// picture's size, 10 to the power of the pull back
const slot = { eye: 0, zoom: 8, rows: 9, middle: 10, scale: 11 } as const
const eyeNumbers = [12, 13, 14, 8, 9, 10] as const

export const tableau: MakeDrawer = (context) => {
  const { nodes, events, camera } = context
  const group = new Group()
  group.matrixAutoUpdate = false
  context.scene.add(group)

  // What a shader knows of the instance it draws, read from the rows by the same names as the crowd's
  const placed = attribute('crowdPlace', 'vec4')
  const own = attribute('crowdOwn', 'vec4')
  const instance: InstanceNodes = {
    last: placed.xy,
    now: placed.zw,
    place: mix(placed.xy, placed.zw, nodes.alpha),
    phase: own.x,
    strength: own.y,
    type: own.z,
    state: attribute('crowdState', 'vec4'),
  }
  // How large the picture is drawn, 10 to the power of the pull back, below 1 as it draws back; and how dim
  const size = uniform(1)
  const dim = uniform(0)
  // Where the middle unit stands on the strip, s and x; how far apart the rows stand, at the picture's size and
  // closed up where a mass needs it; and whether a unit stands alone, which stands it still
  const middleS = uniform(0)
  const middleX = uniform(0)
  const apart = uniform(1)
  const alone = uniform(0)

  const rows = new Rows()
  const perRank = new Uint32Array(rankCount)
  let sequence: SequencePlay | null = null
  let shape: CrowdShape | null = null
  let units: Mesh<BufferGeometry, NodeMaterial> | null = null
  let shade: Mesh<PlaneGeometry, MeshBasicNodeMaterial> | null = null
  let plain = false
  // The tableau last written into the rows, so that a step that changes nothing writes nothing
  let shown = -1
  let count = -1
  let spread = NaN
  // The strip in hand, and whether the units' skin is a card that faces the camera
  let strip: StripShape | null = null
  let facing = false
  // What the placing reads and finds, kept so that a frame makes nothing: the eye, the strip's frame, the place the
  // search finds, and the box of the unit's shape at rest
  const eye: Eye = { at: new Vector3(), right: new Vector3(), up: new Vector3(), ahead: new Vector3(), wide: 1, high: 1 }
  const onStrip: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const found = new Float64Array(3)
  const box = new Box3()
  const kept = new Float64Array(12).fill(NaN)
  let rowsDrawn = 0

  // Has a material lay its shape where its row stands, at the picture's size: as the crowd drawer lays a shape
  // on the strip, a row standing its own reach from the middle unit's place, and the shape and that reach both
  // scaled with the picture. A unit alone stands as its shape is at rest
  function lay(material: NodeMaterial, skin: CrowdSkin, card: boolean, within: LookContext): void {
    material.positionNode = Fn((builder) => {
      const moved = skin.motion ? mix(skin.motion(instance, within), positionGeometry, alone) : positionLocal
      const local = moved.mul(size).toVar()
      const frame = within.shape.frameNode(middleS.add(instance.place.x.mul(apart)), middleX.add(instance.place.y.mul(apart)))
      if (card) return frame.origin.add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(local.x)).add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(local.y))
      if (builder.geometry.hasAttribute('normal')) {
        const normal = normalLocal.toVar()
        normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
      }
      return frame.origin.add(frame.across.mul(local.x)).add(frame.up.mul(local.y)).sub(frame.along.mul(local.z))
    })()
  }

  // The units' skin, the look's or the plain one, as one draw over the rows. The box of its shape at rest gives the
  // height of the unit's middle, which the placing stands on the line of sight, and what a mass's rim must keep
  // inside the picture
  function dress(skin: CrowdSkin, within: LookContext): void {
    const made = skin.near(within, instance)
    try {
      lay(made.material, skin, made.card === true, within)
      made.geometry.computeBoundingBox()
      const bounds = made.geometry.boundingBox
      if (bounds && !bounds.isEmpty()) box.copy(bounds)
      else box.set(box.min.set(0, 0, 0), box.max.set(0, 0, 0))
      made.geometry.setAttribute('crowdPlace', new InterleavedBufferAttribute(rows, 4, 0))
      made.geometry.setAttribute('crowdOwn', new InterleavedBufferAttribute(rows, 4, 4))
      made.geometry.setAttribute('crowdState', new InterleavedBufferAttribute(rows, 4, 8))
    } catch (error) {
      made.geometry.dispose()
      made.material.dispose()
      throw error
    }
    const mesh = new Mesh(made.geometry, made.material)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = () => undefined
    group.add(mesh)
    shape = made
    units = mesh
    facing = made.card === true
    kept[slot.middle] = (box.min.y + box.max.y) / 2
  }

  function clear(): void {
    units?.removeFromParent()
    shape?.geometry.dispose()
    shape?.material.dispose()
    shade?.removeFromParent()
    shade?.geometry.dispose()
    shade?.material.dispose()
    units = null
    shape = null
    shade = null
    strip = null
    shown = -1
    count = -1
    spread = NaN
    rowsDrawn = 0
    kept.fill(NaN)
  }

  // One unit's row. It stood where it stands now: the tableau is the picture at a tick, and nothing of the tick
  // before it is kept, so a hold draws one picture however the frames fell on the way to it
  function row(index: number, s: number, x: number, rank: number): void {
    const at = index * stride
    const data = rows.data
    data[at] = s
    data[at + 1] = x
    data[at + 2] = s
    data[at + 3] = x
    data[at + 4] = (index * phaseStep) % 1
    data[at + 5] = 1
    data[at + 6] = rank
    data[at + 7] = 0
    data[at + 8] = 0
    data[at + 9] = 0
    data[at + 10] = 0
    data[at + 11] = longAgo
  }

  // Writes the rows from the tableau: one unit at the middle, or the mass in its disc by rank. A row holds its reach
  // from the middle unit, along the strip and across it, at the tableau's spread and the spacing a picture with room
  // gives
  function write(): void {
    if (!sequence || !units) return
    const picture = sequence.tableau
    const which = picture.show === 'none' ? 0 : picture.show === 'one' ? 1 : 2
    const many = which === 2 ? Math.max(1, Math.round(picture.count)) : which
    if (which === shown && many === count && picture.spread === spread) return
    shown = which
    count = many
    spread = picture.spread
    alone.value = which === 1 ? 1 : 0
    if (which === 0) {
      units.count = 0
      rowsDrawn = 0
      return
    }
    const drawn = which === 1 ? 1 : ranks(many, capacity, perRank)
    let index = 0
    // The highest rank stands at the middle, so a mass that merges keeps its largest units together
    for (let rank = which === 1 ? 0 : rankCount - 1; rank >= 0 && index < drawn; rank--) {
      const these = which === 1 ? 1 : perRank[rank]
      for (let one = 0; one < these && index < capacity; one++) {
        const out = spacing * picture.spread * Math.sqrt(index)
        const turn = index * golden
        row(index, out * Math.cos(turn), out * Math.sin(turn), rank)
        index += 1
      }
    }
    units.count = index
    rowsDrawn = index
    rows.sent.start = 0
    rows.sent.count = index * stride
    rows.needsUpdate = true
  }

  // Stands the picture for the camera as the rig has just posed it and for how far it is pulled back: the middle
  // unit's place, with its middle on the line of sight at the picture's size, and that size. Where the line meets
  // nothing, which the rig's pose never gives, the middle unit stands on the strip's start
  function stand(zoom: number): void {
    if (!strip) return
    eyeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements, eye)
    const scale = 10 ** -zoom
    kept[slot.scale] = scale
    if (!meet(strip, eye, kept[slot.middle] * scale, facing, onStrip, found)) found.fill(0)
    middleS.value = found[0]
    middleX.value = found[1]
    size.value = scale
  }

  // How much closer than at a spread of 1 a mass stands, so that the rim it would have there stays inside the
  // picture, from the middle unit's place as it stands
  function closer(): number {
    if (!strip) return 1
    strip.frame(found[0], found[1], onStrip)
    const scale = kept[slot.scale]
    const room = reach(eye, onStrip, box, scale, facing, rimDirections)
    return Math.min(1, room / (spacing * Math.sqrt(rowsDrawn - 1) * scale))
  }

  return {
    take(taken) {
      clear()
      sequence = taken.run ? null : taken.sequence
      if (!sequence) return
      const within = context.look()
      strip = within.shape
      const name = 'skins.units'
      const given = taken.options.without === name ? undefined : taken.look?.skins?.units
      plain = true
      if (given) {
        try {
          dress(given, within)
          plain = false
        } catch (error) {
          events.failed(name, error)
        }
      }
      if (plain) dress(plainUnits, within)

      // The shade lies over the whole picture in the screen's own measure, drawn after everything else, and is
      // drawn at every frame of a sequence, clear where nothing is dim, so that it is built as the sequence begins
      const material = new MeshBasicNodeMaterial({ color: '#000000', transparent: true, depthTest: false, depthWrite: false })
      material.vertexNode = vec4(positionGeometry.x, positionGeometry.y, 0, 1)
      material.opacityNode = dim
      shade = new Mesh(new PlaneGeometry(2, 2), material)
      shade.frustumCulled = false
      shade.matrixAutoUpdate = false
      shade.renderOrder = Number.MAX_SAFE_INTEGER
      shade.raycast = () => undefined
      group.add(shade)
      write()
    },
    draw(drawn) {
      if (!sequence) return
      const picture = sequence.tableau
      dim.value = Math.max(0, Math.min(1, picture.dim))
      if (drawn.stepped) write()
      // The picture is stood again only where what it reads has changed, the camera or how far it is pulled back,
      // and its rows spaced again only where that or how many rows stand has changed, so that a held tick draws one
      // picture and a frame that changes nothing works nothing out
      const world = camera.matrixWorld.elements
      const lens = camera.projectionMatrix.elements
      let same = kept[slot.zoom] === picture.zoom && kept[slot.eye + 6] === lens[0] && kept[slot.eye + 7] === lens[5]
      for (let one = 0; one < eyeNumbers.length && same; one++) same = kept[slot.eye + one] === world[eyeNumbers[one]]
      if (!same) {
        for (let one = 0; one < eyeNumbers.length; one++) kept[slot.eye + one] = world[eyeNumbers[one]]
        kept[slot.eye + 6] = lens[0]
        kept[slot.eye + 7] = lens[5]
        kept[slot.zoom] = picture.zoom
        stand(picture.zoom)
      }
      if (!same || kept[slot.rows] !== rowsDrawn) {
        kept[slot.rows] = rowsDrawn
        apart.value = rowsDrawn > 1 ? kept[slot.scale] * closer() : kept[slot.scale]
      }
    },
    count(out: DrawCounts) {
      if (sequence && plain && !out.plain.includes('skins.units')) out.plain.push('skins.units')
    },
    dispose() {
      clear()
      sequence = null
      group.removeFromParent()
    },
  }
}
