// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Walkers on a lattice: points that walk a triangular lattice in sixths of a turn and leave glowing paths
// behind them, as traces on a floor. Until it is built it draws nothing

export interface Options extends TileOptions {
  // How many walkers the tile holds
  readonly walkers?: number
  // How many of the lattice's steps cross the tile: a whole number, so that the lattice meets itself at the
  // tile's edges
  readonly across?: number
  // How wide a path is drawn, as a share of the tile's side
  readonly width?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
