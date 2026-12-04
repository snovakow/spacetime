// Not built yet.

// The seeded source of every chance in a run, so that one seed gives one result
export interface Random {
  // A number from 0 up to, and never, 1
  next(): number
  // A number from low up to, and never, high
  between(low: number, high: number): number
  // A whole number from 0 up to, and never, below
  whole(below: number): number
}

export const createRandom: (seed: number) => Random = () => {
  throw new Error('The seeded source is not built yet')
}
