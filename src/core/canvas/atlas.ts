import type { Canvas2D } from './tile.ts'

// An atlas is one canvas that holds many small pictures side by side, so that one texture and one draw serve all
// of them: the glyphs of every label now, and whatever else is small and drawn in 2D later. This file packs the
// pictures and says where each one stands. It names no type of the browser's, so its arithmetic is tested

// Where one picture stands in the atlas, in pixels from its top left corner
export interface Slot {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

// One small picture: its size in pixels, and how it is drawn with its top left corner at a place
export interface Picture {
  readonly width: number
  readonly height: number
  draw(context: Canvas2D, x: number, y: number): void
}

export interface Atlas {
  readonly width: number
  readonly height: number
  // Where a picture stands, by its name, or undefined for a name the atlas does not hold
  slot(name: string): Slot | undefined
  // Draws every picture at its place, on a canvas of the atlas's size
  draw(context: Canvas2D): void
}

// The smallest power of two that is no less than a length, so that the atlas halves cleanly down its mip chain
const powerOfTwo = (length: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, length)))

// Packs pictures of the sizes given onto shelves: the tallest first, each shelf filled from the left, with a gap
// kept round every picture so that none bleeds into its neighbour when the atlas is read between pixels. It
// gives a slot for each size, in the order the sizes came, and the height the shelves take. A picture wider than
// the atlas has a shelf to itself and runs off it: whoever packs gives an atlas wide enough
export function pack(sizes: readonly { readonly width: number; readonly height: number }[], across: number, gap: number): { height: number; slots: Slot[] } {
  const order = sizes.map((_, place) => place).sort((a, b) => sizes[b].height - sizes[a].height || a - b)
  const slots: Slot[] = Array.from({ length: sizes.length })
  let x = gap
  let y = gap
  let shelf = 0
  for (const place of order) {
    const { width, height } = sizes[place]
    if (x > gap && x + width + gap > across) {
      x = gap
      y += shelf + gap
      shelf = 0
    }
    slots[place] = { x, y, width, height }
    x += width + gap
    if (height > shelf) shelf = height
  }
  return { height: y + shelf + gap, slots }
}

// An atlas of the pictures given, by name, this many pixels across. Its height is what the pictures take, as a
// power of two
export function createAtlas(pictures: Readonly<Record<string, Picture>>, across: number, gap = 2): Atlas {
  const names = Object.keys(pictures)
  const packed = pack(
    names.map((name) => pictures[name]),
    across,
    gap,
  )
  const slots = new Map<string, Slot>(names.map((name, place) => [name, packed.slots[place]]))
  return {
    width: across,
    height: powerOfTwo(packed.height),
    slot: (name) => slots.get(name),
    draw(context) {
      for (const [name, slot] of slots) pictures[name].draw(context, slot.x, slot.y)
    },
  }
}

// What a label may be written in: the digits, the signs of the gates' arithmetic and of a sentence, and the
// letters. A glyph outside these is left out of a label
export const glyphs = '0123456789+−×÷-%.,:;!?\'/()ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'

// How tall a line of glyphs is, and where its baseline lies from its top, each as a share of the font's size:
// room for an accent above and a tail below
const lineHeight = 1.3
const baseline = 0.98
// A glyph's ink may run past its advance at either side, as a slanted or a heavy one does: its picture is this
// much of the font's size wider at each side
const overhang = 0.1

export interface Glyphs extends Atlas {
  // The height of a line, in the atlas's pixels: every glyph's slot is this tall
  readonly line: number
  // How far a glyph moves the pen on, in the atlas's pixels, and how far its slot's left edge stands before the
  // pen. A space moves the pen and has no slot, and a glyph the atlas does not hold moves it nowhere
  advance(glyph: string): number
  readonly before: number
}

// An atlas of the glyphs, drawn white in a face at a size, in pixels. The context is asked how wide each glyph
// is, and nothing is drawn until draw is called. face is as CSS names a font's family, with its weight before it
// where it has one: '700 system-ui'
export function createGlyphs(context: Canvas2D, face: string, size: number, across: number): Glyphs {
  const font = fontOf(face, size)
  context.font = font
  const line = Math.ceil(size * lineHeight)
  const before = Math.ceil(size * overhang)
  const advances = new Map<string, number>()
  const pictures: Record<string, Picture> = {}
  for (const glyph of glyphs) {
    const advance = context.measureText(glyph).width
    advances.set(glyph, advance)
    pictures[glyph] = {
      width: Math.ceil(advance) + 2 * before,
      height: line,
      draw(onto, x, y) {
        onto.fillText(glyph, x + before, y + Math.round(size * baseline))
      },
    }
  }
  advances.set(' ', context.measureText(' ').width)
  const atlas = createAtlas(pictures, across)
  return {
    ...atlas,
    line,
    before,
    advance: (glyph) => advances.get(glyph) ?? 0,
    draw(onto) {
      onto.clearRect(0, 0, atlas.width, atlas.height)
      onto.font = font
      onto.textAlign = 'left'
      onto.textBaseline = 'alphabetic'
      onto.fillStyle = '#ffffff'
      atlas.draw(onto)
    },
  }
}

// A font as the canvas takes one: the face's weight, where it gives one, then the size, then its family
export function fontOf(face: string, size: number): string {
  const weight = /^\s*(\d{3}|bold|normal)\s+(.*)$/.exec(face)
  return weight ? `${weight[1]} ${size}px ${weight[2]}` : `${size}px ${face}`
}
