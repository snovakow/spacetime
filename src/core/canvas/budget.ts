// The budget's arithmetic: the bytes a look's tiles hold on the GPU, mip chains counted, and whether a set of
// them keeps to what a look may hold. It is handed sizes, loop lengths and counts, and names no tile

export const mebibyte = 2 ** 20

// What a look's tiles may hold on the GPU, at every tier, mip chains counted
export const cap = 32 * mebibyte

// The bytes one texture holds, four to a pixel: a square this many pixels a side, of this many layers (a live
// tile is one, a baked loop one a frame), with the chain of mips under each layer, each level half the side of
// the one above down to a pixel
export function bytes(size: number, layers = 1, mips = true): number {
  let sum = 0
  for (let side = size; ; side = Math.max(1, side >> 1)) {
    sum += side * side * 4 * layers
    if (!mips || side === 1) break
  }
  return sum
}

// One texture of a look's tiles, as the budget reads it
export interface Held {
  readonly size: number
  readonly layers: number
}

// The bytes a set of textures holds, mip chains counted
export function total(set: readonly Held[]): number {
  let sum = 0
  for (const held of set) sum += bytes(held.size, held.layers)
  return sum
}

// Whether one more texture may join those a look holds: refused where the set would hold more than the cap
export function admits(set: readonly Held[], more: Held, limit = cap): boolean {
  return total(set) + bytes(more.size, more.layers) <= limit
}
