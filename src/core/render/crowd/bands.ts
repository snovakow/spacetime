import type { Crowd } from '../../rules/world.ts'
import type { Quality } from '../quality.ts'

// The rig looks down the strip, so how far off something stands is its place along the strip from the rig's own.
// The crowd drawer draws each skin's rows in three bands by that: a full shape near, a simpler one in the
// middle, a sprite far off. The bands are measured from the rig and not from the mass, so they hold when the rig
// stands off the mass after a turn

// How some rows of a crowd fall into the bands
export interface Banded {
  near: number
  middle: number
  // The rows the far band draws, which is fewer than stand in it once the tier's instances are passed
  far: number
  // How many rows each row drawn in the far band stands for: 1 until then
  each: number
}

// The near band's rows are counted by how far off they stand, in this many steps of the band's length, to find
// where its cap falls without sorting them. The counts are kept here so that a sorting makes nothing
const steps = 64
const tally = new Uint32Array(steps)

// Sorts the first count of rows, each a row of the crowd, into the bands by how far along the strip each stands
// from the rig's own place, in the list itself: the near band's rows first, then the middle's, then those the far
// band draws, and last those it leaves out. The drawer hands it the rows of one skin at a time, and does not ask
// at all where the bands are switched off. It makes nothing
export const band: (crowd: Crowd, rows: Uint32Array, count: number, rigS: number, quality: Quality, out: Banded) => void = (crowd, rows, count, rigS, quality, out) => {
  const along = crowd.s
  const nearEnd = quality.bands.near
  const middleEnd = quality.bands.middle
  const cap = Math.max(0, quality.bands.nearCap)
  const perLength = nearEnd > 0 ? steps / nearEnd : 0
  tally.fill(0)

  // One pass sets the list in three runs: near rows up to low, middle rows up to mid, far rows from high on
  let low = 0
  let mid = 0
  let high = count
  while (mid < high) {
    const row = rows[mid]
    const off = Math.abs(along[row] - rigS)
    if (off < nearEnd) {
      tally[Math.min(steps - 1, Math.floor(off * perLength))] += 1
      rows[mid] = rows[low]
      rows[low] = row
      low += 1
      mid += 1
    } else if (off < middleEnd) mid += 1
    else {
      high -= 1
      rows[mid] = rows[high]
      rows[high] = row
    }
  }
  let near = low
  let middle = mid - low

  // Past the near band's cap the nearest keep the full shape and the rest take the middle's. The step in which
  // the cap falls is found from the counts, and of the rows in that very step the first met stay
  if (near > cap) {
    let kept = 0
    let edge = 0
    while (kept + tally[edge] <= cap) kept += tally[edge++]
    let spare = cap - kept
    let end = near
    let place = 0
    while (place < end) {
      const row = rows[place]
      const step = Math.min(steps - 1, Math.floor(Math.abs(along[row] - rigS) * perLength))
      if (step < edge || (step === edge && spare-- > 0)) place += 1
      else {
        end -= 1
        rows[place] = rows[end]
        rows[end] = row
      }
    }
    middle += near - end
    near = end
  }

  // Past the instances a tier allows one skin, the far band draws one row for every few. Which are drawn is told
  // by a row's own number, so the same ones are drawn from one tick to the next and the band does not flicker
  let far = count - high
  let each = 1
  if (count > quality.instances && far > 0) {
    each = Math.ceil(far / Math.max(1, Math.floor(quality.instances) - near - middle))
    if (each > 1) {
      let drawn = high
      for (let place = high; place < count; place++) {
        const row = rows[place]
        if (row % each !== 0) continue
        rows[place] = rows[drawn]
        rows[drawn] = row
        drawn += 1
      }
      far = drawn - high
    }
  }

  out.near = near
  out.middle = middle
  out.far = far
  out.each = each
}
