// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Soft lights: discs of light that drift and swell, their light added where they cross, as a haze or the inside
// of a cloud. Until it is built it draws nothing

export interface Options extends TileOptions {
  // Discs with a soft edge that wander, or lights that pulse and leave a short tail. Discs where left out
  readonly kind?: 'discs' | 'liquid'
  // How many lights the tile holds
  readonly count?: number
  // How large a light is, as a share of the tile's side
  readonly size?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
