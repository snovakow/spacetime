import { Fn, attribute, cameraWorldMatrix, float, mix, positionGeometry, texture, vec2, vec4 } from 'three/tsl'
import { CanvasTexture, Color, DynamicDrawUsage, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { createGlyphs, glyphs as glyphSet } from '../canvas/atlas.ts'
import type { World } from '../rules/world.ts'
import type { LabelDrawer, MakeDrawer } from './drawer.ts'
import type { LookContext } from './look.ts'

// A label is any short text drawn in the scene, a number or a word: a gate's own label, the mass's count riding
// over its centre, the number of a group a level counts. They are drawn as instanced quads over one atlas of
// glyphs, in one draw: every label has room for a few glyphs, and each glyph is an instance

// What a label says of the count: nothing, a gain or a loss. Each has its colour
export type LabelTone = 'plain' | 'gain' | 'loss'

// What a look gives the labels
export interface LabelSkin {
  // The face its glyphs are drawn in, as CSS names a font
  readonly font?: string
  // A colour for each tone, as CSS writes one, over the palette's text, gain and loss
  readonly colours?: Readonly<Partial<Record<LabelTone, string>>>
  // Whether a label lies on the strip. It stands facing the camera unless this is set
  readonly lies?: boolean
  // A factor on every label's size, 1 when left out
  readonly size?: number
}

// Room for one label, which whoever asked for it writes and places
export interface Label {
  // What it says: a few glyphs. Asked when it changes, never each frame
  word(text: string, tone?: LabelTone): void
  // A whole number, written digit by digit so that no text is made, with a plus before a gain where signed is set
  number(value: number, tone?: LabelTone, signed?: boolean): void
  // Where it stands: a place on the strip, and a height off it. It may be asked each frame
  place(s: number, x: number, height: number): void
  // How much of it shows, 0 to 1, and a factor on its size. It starts hidden
  show(opacity: number, scale?: number): void
  // Gives its room back
  free(): void
}

// What the labels give another drawer: room for a label of its own, as a blocker's remaining count and a popup's
// rising number are
export interface Labels {
  add(): Label
}

// What a label says of the count, read from the sign it opens with: a gate's label is its kind's own, and says a
// gain with a plus or a times and a loss with a minus or a division
export function toneOf(label: string): LabelTone {
  const sign = label.charAt(0)
  return sign === '+' || sign === '×' ? 'gain' : sign === '−' || sign === '-' || sign === '÷' ? 'loss' : 'plain'
}

// How many labels there is room for, and how many glyphs each may hold
const room = 96
const glyphsEach = 14
// The floats a glyph takes: where its label stands, s, x and a height, and the height of its line in the strip's
// units; its own box in the label, left, bottom, width and height, in lines; its box in the atlas; and its colour
// with how much of it shows
const stride = 16
// The face of the plain labels, the pixels a glyph is drawn at, and the atlas's width
const plainFace = '800 system-ui, sans-serif'
const glyphPixels = 64
const atlasAcross = 1024
// How tall a line of a label stands, in the strip's units, before the look's factor and the label's own
const lineHeight = 0.9

// The labels this drawer writes itself: how high over the strip each stands, and a factor on its size
const gateAt = { height: 1.25, scale: 1.5 }
const countAt = { height: 1.55, scale: 1 }
const groupAt = { height: 1.5, scale: 1 }
// How much of a sealed gate's label shows
const sealedShows = 0.35
// How far over the strip a label that lies on it is laid, so that the strip's own surface does not cut it
const lift = 0.03

const minus = 0x2212
const plus = 0x2b
const zero = 0x30

// The glyphs' buffer, sent in part. As the crowd's rows are, it keeps one range for good, since three empties
// the list of ranges after every sending and a range made at every frame is not wanted
class Glyphs extends InstancedInterleavedBuffer {
  readonly data: Float32Array
  readonly sent = { start: 0, count: 0 }
  constructor() {
    const data = new Float32Array(room * glyphsEach * stride)
    super(data, stride)
    this.data = data
    this.setUsage(DynamicDrawUsage)
    this.updateRanges.push(this.sent)
  }
  override clearUpdateRanges(): void {}
}

// Where a glyph is in the atlas, and how it sits in a line: its box's corners there, 0 to 1, the box's width and
// the pen's advance, in lines, and how far the box's left edge stands before the pen
interface Metric {
  readonly u0: number
  readonly v0: number
  readonly u1: number
  readonly v1: number
  readonly width: number
  readonly advance: number
}

// One label's room: its glyphs, what it says, and where it stands
interface Slot extends Label {
  readonly index: number
  readonly codes: Uint16Array
  length: number
  tone: LabelTone
  live: boolean
}

export const labels: MakeDrawer<LabelDrawer> = (context) => {
  const buffer = new Glyphs()
  const data = buffer.data
  const geometry = new PlaneGeometry(1, 1)
  geometry.setAttribute('labelAt', new InterleavedBufferAttribute(buffer, 4, 0))
  geometry.setAttribute('labelBox', new InterleavedBufferAttribute(buffer, 4, 4))
  geometry.setAttribute('labelCell', new InterleavedBufferAttribute(buffer, 4, 8))
  geometry.setAttribute('labelTint', new InterleavedBufferAttribute(buffer, 4, 12))
  const mesh = new Mesh<PlaneGeometry, MeshBasicNodeMaterial>(geometry)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.raycast = () => undefined
  // Over what stands on the strip and is as clear as it is, a gate's pane among them
  mesh.renderOrder = 10
  context.scene.add(mesh)

  const metrics = new Map<number, Metric>()
  const tints: Record<LabelTone, Color> = { plain: new Color(), gain: new Color(), loss: new Color() }
  let atlas: CanvasTexture | null = null
  let face = ''
  let before = 0
  let lines = lineHeight
  // The glyphs that have changed since they were last sent, from the first up to the one past the last
  let dirtyFrom = Infinity
  let dirtyTo = 0
  // One past the last label in use, which is how far the draw reaches
  let reached = 0
  // The factor on each label's size, as it was last asked, so that a look of another size shows it anew
  const scales = new Float32Array(room).fill(1)

  const touch = (index: number): void => {
    if (index * glyphsEach < dirtyFrom) dirtyFrom = index * glyphsEach
    if ((index + 1) * glyphsEach > dirtyTo) dirtyTo = (index + 1) * glyphsEach
  }

  // Sets a label's glyphs out along its line, about its middle, in its tone's colour. A glyph the atlas does not
  // hold is left out, and a glyph past the label's room is dropped
  function layOut(slot: Slot): void {
    let across = 0
    for (let at = 0; at < slot.length; at++) across += metrics.get(slot.codes[at])?.advance ?? 0
    let pen = -across / 2
    const tint = tints[slot.tone]
    for (let at = 0; at < glyphsEach; at++) {
      const to = (slot.index * glyphsEach + at) * stride
      const metric = at < slot.length ? metrics.get(slot.codes[at]) : undefined
      if (!metric || metric.width === 0) {
        data[to + 6] = 0
        data[to + 7] = 0
        if (metric) pen += metric.advance
        continue
      }
      data[to + 4] = pen - before
      data[to + 5] = -0.5
      data[to + 6] = metric.width
      data[to + 7] = 1
      data[to + 8] = metric.u0
      data[to + 9] = metric.v0
      data[to + 10] = metric.u1
      data[to + 11] = metric.v1
      data[to + 12] = tint.r
      data[to + 13] = tint.g
      data[to + 14] = tint.b
      pen += metric.advance
    }
    touch(slot.index)
  }

  const slots: Slot[] = Array.from({ length: room }, (_, index) => {
    const first = index * glyphsEach * stride
    const slot: Slot = {
      index,
      codes: new Uint16Array(glyphsEach),
      length: 0,
      tone: 'plain',
      live: false,
      word(text, tone = 'plain') {
        slot.length = Math.min(text.length, glyphsEach)
        for (let at = 0; at < slot.length; at++) slot.codes[at] = text.charCodeAt(at)
        slot.tone = tone
        layOut(slot)
      },
      number(value, tone = 'plain', signed = false) {
        // The digits are found last first, then turned about, so that no text is made of the number
        let left = Math.abs(Math.round(value))
        let length = 0
        do {
          slot.codes[length++] = zero + (left % 10)
          left = Math.floor(left / 10)
        } while (left > 0 && length < glyphsEach - 1)
        if (value < 0) slot.codes[length++] = minus
        else if (signed && value > 0) slot.codes[length++] = plus
        for (let low = 0, high = length - 1; low < high; low++, high--) {
          const held = slot.codes[low]
          slot.codes[low] = slot.codes[high]
          slot.codes[high] = held
        }
        slot.length = length
        slot.tone = tone
        layOut(slot)
      },
      place(s, x, height) {
        if (data[first] === s && data[first + 1] === x && data[first + 2] === height) return
        for (let at = 0; at < glyphsEach; at++) {
          const to = first + at * stride
          data[to] = s
          data[to + 1] = x
          data[to + 2] = height
        }
        touch(index)
      },
      show(opacity, scale = 1) {
        scales[index] = scale
        const size = opacity > 0 ? lines * scale : 0
        if (data[first + 3] === size && data[first + 15] === opacity) return
        for (let at = 0; at < glyphsEach; at++) {
          const to = first + at * stride
          data[to + 3] = size
          data[to + 15] = opacity
        }
        touch(index)
      },
      free() {
        if (!slot.live) return
        slot.live = false
        slot.length = 0
        slot.show(0)
        free.push(slot)
        while (reached > 0 && !slots[reached - 1].live) reached -= 1
      },
    }
    return slot
  })
  // The labels not in use, the first to be handed out last
  const free: Slot[] = [...slots].reverse()
  // A label with no room behind it, handed out when every label is in use: it shows nothing
  const none: Label = { word() {}, number() {}, place() {}, show() {}, free() {} }

  function add(): Label {
    const slot = free.pop()
    if (!slot) return none
    slot.live = true
    if (slot.index >= reached) reached = slot.index + 1
    return slot
  }

  // Draws the atlas in a face, and notes where each glyph is in it
  function drawAtlas(font: string): void {
    const canvas = document.createElement('canvas')
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error('The labels need a 2D canvas')
    const glyphs = createGlyphs(pen, font, glyphPixels, atlasAcross)
    canvas.width = glyphs.width
    canvas.height = glyphs.height
    glyphs.draw(pen)
    metrics.clear()
    before = glyphs.before / glyphs.line
    for (const glyph of ` ${glyphSet}`) {
      const slot = glyphs.slot(glyph)
      const advance = glyphs.advance(glyph) / glyphs.line
      metrics.set(
        glyph.charCodeAt(0),
        slot ? { u0: slot.x / glyphs.width, v0: 1 - (slot.y + slot.height) / glyphs.height, u1: (slot.x + slot.width) / glyphs.width, v1: 1 - slot.y / glyphs.height, width: slot.width / glyphs.line, advance } : { u0: 0, v0: 0, u1: 0, v1: 0, width: 0, advance },
      )
    }
    atlas?.dispose()
    atlas = new CanvasTexture(canvas)
    atlas.minFilter = LinearMipmapLinearFilter
    atlas.anisotropy = 4
    face = font
  }

  // The one material of every label. A glyph's quad is set in its label's line; the line then stands at the
  // label's place and height facing the camera, or lies on the strip at its place, whatever its height, with its
  // top towards the far end
  function dress(look: LookContext, lies: boolean): void {
    if (!atlas) return
    const at = attribute('labelAt', 'vec4')
    const box = attribute('labelBox', 'vec4')
    const cell = attribute('labelCell', 'vec4')
    const tint = attribute('labelTint', 'vec4')
    const corner = positionGeometry.xy.add(0.5)
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    material.positionNode = Fn(() => {
      const inLine = box.xy.add(corner.mul(box.zw)).mul(at.w).toVar()
      if (lies) return look.shape.placeNode(at.x.add(inLine.y), at.y.add(inLine.x), float(lift))
      return look.shape
        .placeNode(at.x, at.y, at.z)
        .add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(inLine.x))
        .add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(inLine.y))
    })()
    material.colorNode = tint.rgb
    material.opacityNode = tint.a.mul(texture(atlas, vec2(mix(cell.x, cell.z, corner.x), mix(cell.y, cell.w, corner.y))).a)
    mesh.material?.dispose()
    mesh.material = material
  }

  // The labels this drawer writes itself: one for each gate, one for the mass's count, and one for each group of
  // bodies the level counts
  let world: World | null = null
  let gateLabels: Label[] = []
  let groupLabels: (Label | null)[] = []
  let countLabel: Label | null = null
  let counted = NaN
  let plain = true

  function clear(): void {
    for (const label of gateLabels) label.free()
    for (const label of groupLabels) label?.free()
    countLabel?.free()
    gateLabels = []
    groupLabels = []
    countLabel = null
    world = null
    counted = NaN
  }

  function writeGates(): void {
    if (!world) return
    for (let place = 0; place < gateLabels.length; place++) {
      const gate = world.gates[place]
      gateLabels[place].place(gate.s, gate.x, gateAt.height)
      gateLabels[place].show(gate.taken ? 0 : gate.sealed ? sealedShows : 1, gateAt.scale)
    }
    for (let place = 0; place < groupLabels.length; place++) {
      const label = groupLabels[place]
      if (!label) continue
      const strength = Math.ceil(world.groups[place * 3])
      label.number(strength, 'loss')
      label.place(world.groups[place * 3 + 1], world.groups[place * 3 + 2], groupAt.height)
      label.show(strength > 0 ? 1 : 0, groupAt.scale)
    }
  }

  return {
    add,
    take(taken) {
      clear()
      const look = context.look()
      const skin = taken.options.without === 'skins.labels' ? undefined : taken.look?.skins?.labels
      plain = !skin
      lines = lineHeight * (skin?.size ?? 1)
      tints.plain.set(skin?.colours?.plain ?? look.palette.text)
      tints.gain.set(skin?.colours?.gain ?? look.palette.gain)
      tints.loss.set(skin?.colours?.loss ?? look.palette.loss)
      if (!atlas || (skin?.font ?? plainFace) !== face) drawAtlas(skin?.font ?? plainFace)
      dress(look, skin?.lies === true)
      // What the other drawers have written stays, set out anew in this look's glyphs, colours and size, since a
      // drawer before this one in the list has written its labels while the labels still held the look before
      for (const slot of slots) {
        if (!slot.live) continue
        layOut(slot)
        slot.show(data[slot.index * glyphsEach * stride + 15], scales[slot.index])
      }

      const run = taken.run
      if (!run) return
      world = run.world
      // A gate's label is written in the plain colour: what it says of the count is its pane's to show
      gateLabels = world.gates.map((gate) => {
        const label = add()
        label.word(gate.label)
        return label
      })
      groupLabels = (run.level.play.bodies ?? []).map((group) => (group.counted ? add() : null))
      countLabel = add()
      writeGates()
    },
    draw(frame) {
      if (world) {
        if (frame.stepped) writeGates()
        if (countLabel) {
          const play = context.play
          if (play.count !== counted) {
            counted = play.count
            countLabel.number(counted)
            countLabel.show(counted > 0 ? 1 : 0, countAt.scale)
          }
          const centre = play.centre
          countLabel.place(centre.lastS + (centre.s - centre.lastS) * play.alpha, centre.lastX + (centre.x - centre.lastX) * play.alpha, countAt.height)
        }
      }
      mesh.count = reached * glyphsEach
      if (dirtyTo > dirtyFrom) {
        buffer.sent.start = dirtyFrom * stride
        buffer.sent.count = (dirtyTo - dirtyFrom) * stride
        buffer.needsUpdate = true
        dirtyFrom = Infinity
        dirtyTo = 0
      }
    },
    count(out) {
      if (plain && reached > 0) out.plain.push('skins.labels')
    },
    dispose() {
      clear()
      mesh.removeFromParent()
      geometry.dispose()
      mesh.material?.dispose()
      atlas?.dispose()
      atlas = null
    },
  }
}
