import { reference, stepTicks, stepsTo, ticks, tileTick } from './loop.ts'

// A tile is a square canvas that repeats without a seam and loops without a jump, laid across a look's large
// surfaces: one canvas then moves a whole floor. This file holds what a tile is, what a look says of one, and a
// tile drawn for the game's tick

// Named colours, each as CSS writes one. A look's palette is one of these
export type Colours = Readonly<Record<string, string>>

// What a gradient is to the kit
export interface Gradient {
  addColorStop(offset: number, colour: string): void
}

// The canvas kit's own context: what a tile draws with. It is the calls of the browser's 2D context that the kit
// uses, written out here so that a tile's file names no type of the browser's and loads wherever its arithmetic
// is tested. The browser's context is one of these. It has no filter, since a browser may keep that switched
// off: a soft edge is drawn as a gradient, or with shadowBlur
export interface Canvas2D {
  fillStyle: string | object
  strokeStyle: string | object
  globalAlpha: number
  globalCompositeOperation: string
  lineWidth: number
  lineCap: string
  lineJoin: string
  shadowBlur: number
  shadowColor: string
  font: string
  textAlign: string
  textBaseline: string
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(angle: number): void
  scale(x: number, y: number): void
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void
  ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void
  rect(x: number, y: number, width: number, height: number): void
  fill(): void
  stroke(): void
  clip(): void
  fillRect(x: number, y: number, width: number, height: number): void
  strokeRect(x: number, y: number, width: number, height: number): void
  clearRect(x: number, y: number, width: number, height: number): void
  fillText(text: string, x: number, y: number): void
  measureText(text: string): { readonly width: number }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Gradient
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient
  // A picture drawn once and laid many times: a stamp, or another canvas of the kit's
  drawImage(image: object, x: number, y: number, width: number, height: number): void
}

// What a look says of one tile. Its name is its key among the look's tiles
export interface TileSpec {
  // Its loop, in ticks: 256 unless it asks for longer. A tile drawn for a tick and for that tick a loop later is
  // the same picture
  readonly loop?: 256 | 512 | 1024
  // Whether it moves. One that does not is drawn once, for tick 0, and is none of the two a look may have moving
  readonly moves: boolean
  // The one tick it is drawn for where motion is stilled, and held at: a tile that flashes names one, and one
  // that leaves this out moves there as it does anywhere
  readonly still?: number
  // Drawn as light on black, and laid clear where it is black: each pixel as solid as its brightest channel,
  // and its colour that colour over its solid, as light added over a clear canvas would read. A trail fades out
  // exactly toward black, and toward clear it cannot, since erasing a share of a faint alpha leaves it as it
  // was; so a technique that fades a trail and is given no ground draws on black and says so here
  readonly light?: true
  // Draws the tile for a tick, on a square canvas this many pixels a side, in the look's colours. The tick is
  // even, from 0 up to its loop. It is asked in step order, every two ticks from 0 up to its loop and round
  // again, and for one whole loop before it is first shown, baked or measured, so a trail it leaves has faded in
  // by then; the canvas is its own from one step to the next, and is clear before the first. It keeps five
  // rules: what it draws past an edge it draws again in from the opposite edge; it draws for the tick it is
  // handed, and never for a count of its own; every turning rate is a whole number of turns a loop, and every
  // drift a whole number of tile widths; what it scatters comes from a hash of an index; and a trail fades out
  // inside the loop
  draw(context: Canvas2D, size: number, tick: number, palette: Colours): void
}

// What every technique of the kit may be asked, whatever it draws. A technique is a tile ready made: a look
// calls one for a TileSpec, and never edits one
export interface TileOptions {
  readonly loop?: 256 | 512 | 1024
  // The colours it draws in, each by its name in the look's palette or as CSS writes one. The technique's own
  // where left out
  readonly colours?: readonly string[]
  // What lies under the drawing, by its name in the palette or as CSS writes one. Left out, the tile is clear
  // wherever nothing is drawn, and is laid over whatever stands behind it
  readonly under?: string
  // Sets two tiles of one technique apart: what each scatters is hashed with it
  readonly seed?: number
}

// A tile on its canvas, brought to the game's tick as the game goes on
export interface DrawnTile {
  // Its loop, in ticks, and the pixels a side of its canvas
  readonly loop: number
  readonly size: number
  // The tick of its loop it was last drawn for, or -1 before it is first drawn
  readonly drawn: number
  // Draws it for a tick of the game, taking every step since the tick it was last drawn for in order, and a
  // whole loop of them the first time, so that its trails are what they would be had it been drawn all along.
  // Whether its picture changed: never again for a tile that does not move, once it is drawn
  to(tick: number): boolean
}

// How a tile is drawn: at which of a look's two places for a moving tile, which steps on alternate ticks, and
// whether motion is stilled, which holds a tile that names a still tick at it
export interface DrawnOptions {
  readonly slot?: 0 | 1
  readonly still?: boolean
}

// A tile drawn on a canvas this many pixels a side, in a palette. Nothing is drawn until it is first brought to
// a tick
export function drawTile(spec: TileSpec, context: Canvas2D, size: number, palette: Colours, options: DrawnOptions = {}): DrawnTile {
  const loop = spec.loop ?? ticks
  const slot = options.slot ?? 0
  // A tile that does not move is drawn once, for tick 0, and one stilled at a tick once, for that tick
  const held = !spec.moves ? 0 : options.still && spec.still !== undefined ? tileTick(spec.still, loop) : -1
  let drawn = -1
  // Each step starts from the canvas's own pixels, whatever the last step left the transform at
  const step = (tick: number): void => {
    context.setTransform(1, 0, 0, 1, 0, 0)
    spec.draw(context, size, tick, palette)
  }
  return {
    loop,
    size,
    get drawn() {
      return drawn
    },
    to(tick) {
      if (held >= 0) {
        if (drawn >= 0) return false
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, size, size)
        step(held)
        drawn = held
        return true
      }
      const target = tileTick(tick, loop, slot)
      const steps = stepsTo(drawn, target, loop)
      if (steps === 0) return false
      if (drawn < 0) {
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, size, size)
      }
      for (let left = steps - 1; left >= 0; left--) step(((target - left * stepTicks) % loop + loop) % loop)
      drawn = target
      return true
    },
  }
}

// A colour by its name in the palette, or as CSS writes one where the palette has no such name
export function colourOf(palette: Colours, name: string): string {
  return palette[name] ?? name
}

// Sets a canvas this many pixels a side to draw in the reference square, and gives the pixels a unit of it
// spans: what a shadow's blur, which no transform scales, is multiplied by
export function toReference(context: Canvas2D, size: number): number {
  const scale = size / reference
  context.setTransform(scale, 0, 0, scale, 0, 0)
  return scale
}

// A round light at a place in the reference square, filled with a gradient made once round nought with a radius
// of one, so that no gradient is made in a step: the transform carries it to the place and the size. The canvas
// is left drawing in the reference square
export function disc(context: Canvas2D, scale: number, x: number, y: number, radius: number, gradient: object): void {
  context.setTransform(scale * radius, 0, 0, scale * radius, scale * x, scale * y)
  context.fillStyle = gradient
  context.beginPath()
  context.arc(0, 0, 1, 0, 2 * Math.PI)
  context.fill()
  context.setTransform(scale, 0, 0, scale, 0, 0)
}

// A colour with no solid at all, for a gradient to fade out to: the colour itself, so that the fade does not run
// through black on its way, as one to a clear black would. The canvas is asked how it reads the colour, as six
// hex digits or as rgba, since a colour may be any CSS colour or a name in the palette
export function clearOf(context: Canvas2D, colour: string): string {
  context.fillStyle = colour
  const read = context.fillStyle
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(read)
  if (hex) return `rgba(${parseInt(hex[1], 16)}, ${parseInt(hex[2], 16)}, ${parseInt(hex[3], 16)}, 0)`
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(read)
  if (rgb) return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, 0)`
  return 'rgba(0, 0, 0, 0)'
}
