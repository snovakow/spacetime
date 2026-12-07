// Adapted from Blue Sunset Environments: the places taken round a canvas that repeats, in scripts/experiments.mjs.

// The repeat's arithmetic: a place taken round a tile's edges, the nearer way from one place to another across
// them, and the places a shape is drawn at so that what runs past an edge is drawn again in from the opposite
// one. A tile repeats both ways, and a shape cut at an edge would leave a seam where the tile meets its copy

// A place along an axis taken round a size: past one edge it is in at the other. A remainder keeps the sign of
// what it divides, hence twice
export function around(value: number, size: number): number {
  return ((value % size) + size) % size
}

// The way from one place to another along an axis that repeats round a size, through an edge where that is
// nearer: from -size / 2 up to size / 2
export function nearest(from: number, to: number, size: number): number {
  return around(to - from + size / 2, size) - size / 2
}

// The offsets a shape is drawn at, so that wherever it crosses an edge it is drawn again from the opposite one.
// The shape lies inside the box from (x0, y0) to (x1, y1), its corners in either order, with pad round it for
// a glow or a line's width, and stands inside the tile or across its edges by less than the tile's side. The
// offsets are written into out as pairs, across then down, (0, 0) first, and their count is given: one for a
// shape inside the tile, two by an edge, four by a corner. out holds eight
export function copies(x0: number, y0: number, x1: number, y1: number, pad: number, size: number, out: Float64Array): number {
  const across = shiftOf(Math.min(x0, x1) - pad, Math.max(x0, x1) + pad, size)
  const down = shiftOf(Math.min(y0, y1) - pad, Math.max(y0, y1) + pad, size)
  out[0] = 0
  out[1] = 0
  let count = 1
  if (across !== 0) {
    out[2] = across
    out[3] = 0
    count = 2
  }
  if (down !== 0) {
    out[count * 2] = 0
    out[count * 2 + 1] = down
    count++
    if (across !== 0) {
      out[count * 2] = across
      out[count * 2 + 1] = down
      count++
    }
  }
  return count
}

// Where a span along one axis is drawn again: a tile's side on past the far edge where it runs out over the near
// one, back where it runs out over the far one, and nowhere where it stays inside. One that runs out over both
// is wider than the tile, which no technique draws
function shiftOf(low: number, high: number, size: number): number {
  if (low < 0) return size
  if (high > size) return -size
  return 0
}
