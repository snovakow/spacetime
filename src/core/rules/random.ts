// The seeded source of every chance in a run, so that one seed gives one result
export interface Random {
  // A number from 0 up to, and never, 1
  next(): number
  // A number from low up to, and never, high
  between(low: number, high: number): number
  // A whole number from 0 up to, and never, below
  whole(below: number): number
}

// Two to the thirty-second: a draw is thirty-two bits, taken as a fraction of this
const span = 4294967296

// A small generator with thirty-two bits of state, which is plenty for a level a minute long and costs a few
// whole-number operations a draw. A seed is taken as a whole number of thirty-two bits, so two seeds that differ
// only past those bits, or only in a fraction, give the same draws
export const createRandom: (seed: number) => Random = (seed) => {
  // The state is kept in an array of one, and not in a variable of this function: a whole number too large for
  // the engine to hold in place is made anew on the heap at every write to such a variable, and nothing is to
  // be made in a step
  const state = new Uint32Array(1)
  state[0] = seed
  const next = (): number => {
    state[0] += 0x6d2b79f5
    const held = state[0]
    let mixed = Math.imul(held ^ (held >>> 15), held | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / span
  }
  return {
    next,
    between: (low, high) => low + (high - low) * next(),
    whole: (below) => Math.floor(next() * below),
  }
}
