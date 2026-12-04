// Not built yet.
import { vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { StageContext, Taken } from './drawer.ts'
import type { Palette } from './look.ts'
import type { Quality } from './quality.ts'
import type { DrawCounts } from './stage.ts'

// A look's tiles as textures. This is the first form of what a part asks of them, and it is settled with the rest
// of the kit. Until they are built every tile is clear

export interface Tiles {
  // A tile's picture, by its name in the look, read at a place across it or at the surface's own where none is
  // given. It is the same call whether the tile is drawn live or played from a baked loop, and the tile is made
  // the first time a part asks for it
  node(name: string, uv?: Node<'vec2'>): Node<'vec4'>
}

// The tiles of the look in hand, as the stage holds them
export interface LaidTiles extends Tiles {
  // Draws each moving tile that is due at this tick, and sends the renderer what changed
  step(tick: number): void
  // Fills the seam and the loop, where they were measured
  count(out: DrawCounts): void
  dispose(): void
}

// The tiles of what was taken, at a tier's quality, in the palette already laid for it. It is asked while the
// look's context is being made, so it does not ask the stage's context for that
export const createTiles: (stage: StageContext, taken: Taken, palette: Palette, quality: Quality) => LaidTiles = () => ({
  node: () => vec4(0, 0, 0, 0),
  step() {},
  count() {},
  dispose() {},
})
