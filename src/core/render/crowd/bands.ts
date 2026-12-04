// Not built yet.
import type { Crowd } from '../../rules/world.ts'
import type { Quality } from '../quality.ts'

// The rig looks down the strip, so how far off something stands is its place along the strip from the rig's own.
// The crowd drawer draws each skin's rows in three bands by that: a full shape near, a simpler one in the
// middle, a sprite far off. Until the bands are built every row is of the near band

// How some rows of a crowd fall into the bands
export interface Banded {
  near: number
  middle: number
  // The rows the far band draws, which is fewer than stand in it once the tier's instances are passed
  far: number
  // How many rows each row drawn in the far band stands for: 1 until then
  each: number
}

// Sorts the first count of rows, each a row of the crowd, into the bands by how far along the strip each stands
// from the rig's own place, in the list itself: the near band's rows first, then the middle's, then those the far
// band draws. The drawer hands it the rows of one skin at a time, and does not ask at all where the bands are
// switched off. It makes nothing
export const band: (crowd: Crowd, rows: Uint32Array, count: number, rigS: number, quality: Quality, out: Banded) => void = (_crowd, _rows, count, _rigS, _quality, out) => {
  out.near = count
  out.middle = 0
  out.far = 0
  out.each = 1
}
