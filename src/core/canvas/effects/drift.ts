// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Stamps that fall and drift: one small picture laid many times, each falling, swaying and turning at its own
// pace, as snow or a field of stars. Until it is built it draws nothing

export interface Options extends TileOptions {
  // What is laid: the kit's stars, each in its share, or a soft glow in the tile's colours. Stars where left out
  readonly stamps?: 'stars' | 'glow'
  // How many the tile holds
  readonly count?: number
  // How large one is drawn, as a share of the tile's side
  readonly size?: number
  // How many of the tile's heights each falls in one loop: a whole number, and nought for a field that only
  // sways and twinkles
  readonly fall?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
