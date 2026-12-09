import type { Quality } from './quality.ts'

// Whether a look's laid tiles are kept across a take or made again. Making them costs: where the tier bakes, a
// tile's whole loop is drawn and copied, and a live tile is warmed by a loop of its own steps. So a set is kept
// from one run to the next while what its making reads stands, and made again, the old set let go, only where
// something of that has changed. And a tile's mode and its size are settled at a level's start: a tier that
// changes in play, by the governor's step or by a choice at a pause, leaves the tiles as they were made until the
// next run begins. This file imports no package, so its rule is tested

// What a set of tiles was made for: everything its making reads but two. One is which tiles the parts ask for, and
// in what order, which decides a look's first moving tile and its second. That follows from the parts that are
// built, which change with the level, by the skins its cast names; with the tier, by the pipeline's nodes it
// draws; and with whether a run is drawn: with none, only the backdrop, the light, the units' skin and the
// pipeline are. So a kept set holds every tile asked for since it was made, a moving one first or second as it was
// when first asked for, and a look's limits, two moving tiles and the bytes its tiles may hold, bind all of them
// together, where a set made fresh holds only those of the take in hand. The proof look's parts ask for its sky
// and then its floor wherever they are built, so for it each tile holds the same place in a kept set as in a fresh
// one. The other is the stage's tick, which a live tile is drawn to as it is made: a kept tile is brought on from
// the tick it was last drawn for by its own steps, as a fresh one is warmed by them
export interface TilesMadeFor {
  // The look and the variant drawn of it, each by the one object the page holds: the tiles a part may ask for and
  // the palette they are drawn in are laid from these two and nothing else
  readonly look: object | null
  readonly variant: object | null
  // Whether motion is stilled, which holds a tile that names a still tick at it; the one thing of the look drawn
  // plain, by its name; and whether each tile's seam and loop are measured as it is made
  readonly reduceMotion: boolean
  readonly without: string | null
  readonly measure: boolean
  // The tier's tiles: drawn live or played from a baked loop, and the pixels a side of a look's first moving tile
  // and of its second
  readonly live: boolean
  readonly size: number
  readonly second: number
}

// The options of the stage that a tile's making reads. The stage holds others besides, which none reads
export interface MadeWith {
  readonly reduceMotion: boolean
  readonly without: string | null
  readonly measure: boolean
}

// What a making reads, from the look, the variant of it that is drawn, the stage's options and the tier's quality
export function madeFor(look: object | null, variant: object | null, options: MadeWith, quality: Quality): TilesMadeFor {
  const { live, size, second } = quality.tiles
  return { look, variant, reduceMotion: options.reduceMotion, without: options.without, measure: options.measure, live, size, second }
}

// Whether a set made for one making serves another, taken up with the clock in play: a run at its tick, or none
// where a sequence or nothing is drawn. The look, the variant and the options a making reads must stand. The tier's
// tiles must stand as well where a level starts, which is a take of a run still at its first tick, before it has
// moved, or of no run; past a run's first tick the set is kept whatever the tier's tiles now are, so that a step
// in play changes no tile's mode or size. Where there is no set yet, one is made
export function keeps(made: TilesMadeFor | null, now: TilesMadeFor, run: { readonly tick: number } | null): boolean {
  if (made === null) return false
  if (made.look !== now.look || made.variant !== now.variant) return false
  if (made.reduceMotion !== now.reduceMotion || made.without !== now.without || made.measure !== now.measure) return false
  if (run !== null && run.tick > 0) return true
  return made.live === now.live && made.size === now.size && made.second === now.second
}
