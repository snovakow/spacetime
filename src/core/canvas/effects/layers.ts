// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Layers that slide: skylines one behind another, each sliding across the tile at its own rate, as ridges do
// beside a road. Until it is built it draws nothing

// One skyline, filled from its line down to the tile's bottom edge
export interface Layer {
  // By its name in the look's palette, or as CSS writes one
  readonly colour: string
  // How high its line stands, as a share of the tile's height from its bottom edge, and how far it rises and
  // falls about that, as a share of the same
  readonly height: number
  readonly rough: number
  // How many of the tile's widths it slides in one loop, to the right or, below nought, to the left: a whole
  // number, and nought for one that stands still
  readonly slide: number
}

export interface Options extends TileOptions {
  // From the furthest to the nearest
  readonly layers: readonly Layer[]
}

export const tile: (options: Options) => TileSpec = () => ({ moves: true, draw() {} })
