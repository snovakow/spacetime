import type { BeatKind } from './beat.ts'

// The pull back: one unit stands at the centre while the view draws back from one size to another, through every
// power of ten between at one steady rate. Its view on the page is a frame for each power, with its length
export interface PullbackSpec {
  // Sizes in metres. A journey's passage leaves them out, and they are filled from the two levels' places
  readonly from?: number
  readonly to?: number
}

// What its view draws: the size the view stands at, as a power of ten of a metre. The rest it reads from its
// step's own data
export type PullbackView = number

// The powers of ten between its two sizes, signed: below 0 where it draws in. None where either is missing
function between(spec: PullbackSpec): number {
  const { from, to } = spec
  return from !== undefined && to !== undefined && from > 0 && to > 0 ? Math.log10(to / from) : 0
}

export const pullback: BeatKind<PullbackSpec, PullbackView> = {
  built: true,
  tuning: {},
  powers: (spec) => Math.abs(between(spec)),
  write(spec, u, _mass, tableau) {
    const powers = between(spec)
    tableau.show = 'one'
    tableau.count = 1
    tableau.zoom = u * powers
    return (spec.from !== undefined && spec.from > 0 ? Math.log10(spec.from) : 0) + u * powers
  },
}
