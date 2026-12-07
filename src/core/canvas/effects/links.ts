// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Linked nodes: points that drift, each joined by a line to those within its reach, as a web. Until it is built
// it draws nothing

export interface Options extends TileOptions {
  // A net of nodes and their lines, or stars strung along the paths of guides that wander. A net where left out
  readonly kind?: 'net' | 'stars'
  // How many nodes the tile holds
  readonly count?: number
  // How far apart two nodes may be and still be joined, as a share of the tile's side: under a half, so that no
  // line jumps from one edge to the other
  readonly reach?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
