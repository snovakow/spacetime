import type { Built } from './kind.ts'
import type { Level, Specs } from './level.ts'
import type { Kinds } from './registry.ts'

// What a formation is: where each unit of the mass stands about its centre
export interface Formation<S = {}, N extends object = {}> extends Built<S, N> {
  // The slot of one unit among those drawn, from the centre: s along the strip, behind the centre when negative,
  // and x across it. spread is the factor on its spacing, 1 when neutral, and lane the width the mass has to
  // stand in, so that a formation fits between the walls it is given
  slot(index: number, count: number, spread: number, lane: number, spec: S, numbers: N, out: { s: number; x: number }): void
  // Every fault in its data, in words
  validate?(spec: S, level: Level<Specs>, kinds: Kinds): readonly string[]
}

// How many units merge into one of the next rank
export const merge = 10

// The count sets strength, not the number drawn. Up to the most that may be drawn, every unit stands for one.
// Past it, ten units merge into one that stands for ten, a rank up, and only as many as it takes to fit, so the
// mass stays full while its count climbs; once every unit is of that rank, tens of those merge in turn. This
// writes how many units of each rank are drawn, the lowest rank first, and gives the number drawn in all. The
// ranks always add up to the count: units[0], and ten times units[1], and a hundred times units[2], and so on.
// With too few ranks to hold a count, the last takes what is left, and more are drawn than the most
export function ranks(count: number, most: number, units: Uint32Array | number[]): number {
  let drawn = Math.max(0, Math.floor(count))
  // The units of the rank in hand, before any of them merge
  let here = drawn
  let rank = 0
  units.fill(0)
  for (; rank + 1 < units.length && drawn > most; rank++) {
    // Each merge draws nine fewer
    const merges = Math.min(Math.floor(here / merge), Math.ceil((drawn - most) / (merge - 1)))
    units[rank] = here - merges * merge
    drawn -= merges * (merge - 1)
    here = merges
  }
  units[rank] = here
  return drawn
}
