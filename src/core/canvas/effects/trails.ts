// Not built yet.
import type { TileOptions, TileSpec } from '../tile.ts'

// Trails by fading, with light added: particles that leave what they drew to fade behind them, as threads of
// gas or dust. Until it is built it draws nothing

export interface Options extends TileOptions {
  // Particles that drift together, or swirls of them on orbits about a guide that wanders. Drifting where left
  // out
  readonly kind?: 'drift' | 'swirl'
  // How many particles the tile holds
  readonly count?: number
  // The share of a trail's light that each step takes off it. Whatever is given, a trail has faded out inside
  // the loop
  readonly fade?: number
}

export const tile: (options?: Options) => TileSpec = () => ({ moves: true, draw() {} })
