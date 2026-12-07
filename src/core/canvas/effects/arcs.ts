// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Arcs that branch: forks of light that strike across the tile and are gone. A strike is a flash, so the tile
// keeps the limit on flashes by its own arithmetic: its strikes come no faster than three a second, and where
// motion is stilled it holds one frame, which its TileSpec names. Until it is built it draws nothing

export interface Options extends TileOptions {
  // How many strikes a loop holds, the limit on flashes allowing
  readonly strikes?: number
  // How many times an arc may fork
  readonly forks?: number
  // How wide an arc's trunk is drawn, as a share of the tile's side
  readonly width?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, still: 0, draw() {} })
