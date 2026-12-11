import type { BeatKind } from './beat.ts'

// The counter of years: it runs from one date to another, evenly through the years or evenly through the powers
// of ten, and names each mark as it passes it. It is drawn on the page alone: the picture is left to the beats
// beside it
export interface CountSpec {
  // Years from today, the past below zero. A journey's passage leaves them out, and they are filled from the two
  // levels' places
  readonly from?: number
  readonly to?: number
  // Evenly through the years, or through the powers of ten, which a count far into the future needs to be seen to
  // move at all
  readonly by: 'years' | 'powers'
  // Named as the count passes each, in years from today
  readonly marks?: readonly { readonly at: number; readonly name: string }[]
  // Ends on ∞: the counter runs out of digits
  readonly last?: 'infinity'
}

// What its view draws: the years the counter reads, or Infinity once it has run out of digits. A count by powers
// reads the date it has come to, as years from today; a count through the years reads how many have passed since
// it began. The marks its view names are those the date has passed, read from its step's own data
export type CountView = number

// Where the count stands at u, in years from today
export function dateAt(spec: CountSpec, u: number): number {
  const from = spec.from ?? 0
  const to = spec.to ?? from
  if (spec.by === 'powers' && from > 0 && to > 0) return 10 ** (Math.log10(from) + u * Math.log10(to / from))
  return from + u * (to - from)
}

// The powers of ten a count by powers spans. A count through the years spans none: its step says its ticks
function powersOf(spec: CountSpec): number {
  const { from, to } = spec
  return spec.by === 'powers' && from !== undefined && to !== undefined && from > 0 && to > 0 ? Math.abs(Math.log10(to / from)) : 0
}

export const count: BeatKind<CountSpec, CountView> = {
  built: true,
  tuning: {},
  powers: powersOf,
  write(spec, u) {
    if (u >= 1 && spec.last === 'infinity') return Infinity
    const date = dateAt(spec, u)
    return Math.abs(spec.by === 'powers' ? date : date - (spec.from ?? 0))
  },
}
