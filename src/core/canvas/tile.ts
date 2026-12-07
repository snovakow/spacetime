// Not built yet.

// A tile is a square canvas that repeats without a seam and loops without a jump, laid across a look's large
// surfaces: one canvas then moves a whole floor. This file holds what a tile is, and what a look says of one.
// Drawing one for a tick comes with the rest of the canvas kit; until then no tile is drawn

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
