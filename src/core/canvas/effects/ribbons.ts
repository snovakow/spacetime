// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Ribbons: bands of a few strands each, curves that sway by sines of the tile's clock, their light added, as
// light on water or standing in a cavity. Until it is built it draws nothing

export interface Options extends TileOptions {
  // How many ribbons cross the tile, and how many strands each has
  readonly count?: number
  readonly strands?: number
  // How wide a strand is drawn, as a share of the tile's side
  readonly width?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
