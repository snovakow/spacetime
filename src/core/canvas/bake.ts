import { frameTicks, frames } from './loop.ts'
import { difference, seam, wrap } from './measure.ts'
import { drawTile } from './tile.ts'
import type { Canvas2D, Colours, TileSpec } from './tile.ts'

// A baked loop: since a tile's loop is exact, it can be drawn once, frame by frame, and played back with no
// canvas work in a frame. Each frame is copied as it is drawn into a column of frames on a second canvas, which
// is read back once at the end rather than once a frame. The frames are kept one after another, top row first,
// ready for one array texture

// A context whose pixels can be read back, as a canvas's is
export interface Readable extends Canvas2D {
  getImageData(x: number, y: number, width: number, height: number): { readonly data: ArrayLike<number> }
}

export interface Baked {
  // Its loop in ticks, the pixels a side of a frame, and the frames, four bytes a pixel, one after another
  readonly loop: number
  readonly size: number
  readonly frames: number
  readonly data: Uint8Array
  // The measures it was held to as it was baked: its first frame's seam, its first frame against the frame a
  // loop later, and how its last frame runs into its first against its widest step
  readonly seam: number
  readonly loopDifference: number
  readonly wrap: number
}

// The column a bake copies its frames into: this many pixels across, and a frame more than a loop holds tall,
// for the first frame a loop later
export function columnSize(size: number): { readonly width: number; readonly height: number } {
  return { width: size, height: size * (frames + 1) }
}

// Bakes a tile's loop: drawn on a canvas this many pixels a side, whose picture is given to be copied, a whole
// loop to warm it, then the loop again with a frame copied into the column every frameTicks, and one frame past
// it for the first frame a loop later
export function bake(spec: TileSpec, context: Canvas2D, picture: object, column: Readable, size: number, palette: Colours): Baked {
  const tile = drawTile(spec, context, size, palette)
  const loop = tile.loop
  const every = frameTicks(loop)
  column.setTransform(1, 0, 0, 1, 0, 0)
  column.globalAlpha = 1
  column.globalCompositeOperation = 'source-over'
  // The first draw warms the tile by a loop ending at tick 0, which is the first frame. A frame is laid over
  // nothing, so it is copied as it is
  for (let frame = 0; frame <= frames; frame++) {
    tile.to(frame === frames ? loop : frame * every)
    column.clearRect(0, frame * size, size, size)
    column.drawImage(picture, 0, frame * size, size, size)
  }
  const all = Uint8Array.from(column.getImageData(0, 0, size, size * (frames + 1)).data)
  const length = size * size * 4
  const data = all.subarray(0, length * frames)
  const first = data.subarray(0, length)
  return {
    loop,
    size,
    frames,
    data,
    seam: seam(first, size),
    loopDifference: difference(first, all.subarray(length * frames, length * (frames + 1))),
    wrap: wrap(data, size, frames),
  }
}
