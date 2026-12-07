// Adapted from Blue Sunset Environments: the hash of an index, in scripts/experiments.mjs.

// The kit's hash of an index: what a tile scatters comes from it, and never from kept random state, so that a
// tile drawn for a tick is the same picture whenever it is drawn, live, baked or measured

// The keys a hash is salted with, so that one index gives several values with nothing in common: a place
// across, a place down, a speed
export const keys = [12.9898, 78.233, 39.3467, 94.673, 51.771, 24.7351] as const

// A hash of an index, from 0 up to 1: the fraction of a large multiple of the sine of the index times a key. An
// index is a whole number, and two of them hash far apart however near they are
export function hash(index: number, key: number = keys[0]): number {
  const value = Math.abs(Math.sin(index * key) * 43758.5453)
  return value - Math.floor(value)
}

// The multipliers that draw more values from one hash, each the fraction of the hash times one of them: a few
// values an index for the cost of one sine
const parts = [7.31, 13.73, 23.17, 31.71, 57.13, 91.37] as const

// Another value from 0 up to 1 drawn from a hash, the first to the sixth
export function part(hashed: number, which: 0 | 1 | 2 | 3 | 4 | 5): number {
  const value = hashed * parts[which]
  return value - Math.floor(value)
}

// An index moved by a seed, so that two tiles of one technique scatter apart: far enough that the indices a
// tile uses never meet another seed's
export function seeded(index: number, seed: number): number {
  return index + seed * 4099
}
