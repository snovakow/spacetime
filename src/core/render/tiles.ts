// Not built yet.
import { vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type { StageContext, Taken } from './drawer.ts'
import type { Palette } from './look.ts'
import type { Quality } from './quality.ts'
import type { DrawCounts } from './stage.ts'

// A look's tiles as textures. This file holds what a part asks of them. Until they are built every tile is clear

export interface Tiles {
  // A tile's picture, by its name among the tiles of the look and of the variant drawn, read at a place across
  // it or at the surface's own where none is given; a place past the tile's edge reads the tile again, since it
  // repeats. It is the same call whether the tile is drawn live or played from a baked loop. A tile is made the
  // first time a part asks for it, so one that no part asks for costs nothing, and a look's limits bind what is
  // made: a moving tile asked for past the two a look may have, or one that would take the look's tiles past
  // the bytes its tier allows, is refused, and the stage says so. A tile that is refused, that the look does
  // not name or that the address asks to be left out is clear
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
