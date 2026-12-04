import type { Tier } from '../render/quality.ts'

// The harness flags are read from the page's address, once, here and nowhere else, and routed from here to the
// run, the stage and the host. They are how a check plays the page with no pressing: most set what a player
// could not, and none is saved

export interface Flags {
  // Start at this level. With the pilot its run starts at once; without, its card opens
  level: string | null
  // The pilot steers; 'worst', it seeks the worst in reach
  pilot: boolean | 'worst'
  // The run's seed
  seed: number | null
  // Run this many seconds of whichever clock is in play, then hold
  at: number | null
  // The count the run starts at, and the sight it starts with
  mass: number | null
  sight: number | null
  // Start on WebGL 2
  webgl: boolean
  // The panel, the orbit camera and the frame meter, with the marks that prove the drawing
  debug: boolean
  // Play the core's own small game
  fixture: boolean
  // Over the setting and the system, and not saved
  motion: 'reduce' | 'full' | null
  // false draws every instance in its near shape
  bands: boolean
  // The most bodies the run is made with
  horde: number | null
  // Pin the tier, which stills the governor
  tier: Tier | null
  // Draw this variant of the look, and draw one thing of it plain, by its name
  variant: string | null
  without: string | null
  // Milliseconds burnt in each frame
  load: number | null
  // Lose the device at this second of play
  lose: number | null
  // Take the look down and up this many times
  cycle: number | null
  // Measure each tile's seam and loop as it is built
  measure: boolean
  // Play the passage into this level, and the ending of this journey: the first journey that has one where it
  // names none
  passage: string | null
  ending: string | null
}

// A flag that is a switch is on where the address names it, whatever it is set to, but for these
const offWords = new Set(['off', 'false', 'no', '0'])
const tiers: readonly Tier[] = ['phone', 'mid', 'full']

// The flags of an address's query, each at its default where the query does not set it. A value that cannot be
// what its flag asks for is taken as not given, so a mistyped address plays as plain a page as it can
export const parseFlags: (search: string) => Flags = (search) => {
  const query = new URLSearchParams(search)
  const text = (name: string): string | null => {
    const value = query.get(name)
    return value === null || value.trim() === '' ? null : value.trim()
  }
  const on = (name: string): boolean => query.has(name) && !offWords.has((query.get(name) ?? '').trim().toLowerCase())
  // A number at least as large as the least it may be, and a whole one where it must be
  const number = (name: string, least: number, whole = false): number | null => {
    const given = text(name)
    if (given === null) return null
    const value = Number(given)
    if (!Number.isFinite(value) || value < least || (whole && !Number.isInteger(value))) return null
    return value
  }

  const pilot = text('pilot')
  const motion = text('motion')
  const tier = text('tier')
  return {
    level: text('level'),
    pilot: !query.has('pilot') ? false : pilot === 'worst' ? 'worst' : on('pilot'),
    seed: number('seed', -Infinity, true),
    at: number('at', 0),
    mass: number('mass', 1),
    sight: number('sight', 0),
    webgl: on('webgl'),
    debug: on('debug'),
    fixture: on('fixture'),
    motion: motion === 'reduce' || motion === 'full' ? motion : null,
    // On unless the address turns it off, by any of the words that turn a switch off
    bands: !query.has('bands') || on('bands'),
    horde: number('horde', 0, true),
    tier: tiers.find((one) => one === tier) ?? null,
    variant: text('variant'),
    without: text('without'),
    load: number('load', 0),
    lose: number('lose', 0),
    cycle: number('cycle', 0, true),
    measure: on('measure'),
    passage: text('passage'),
    // Named with nothing, it is the first journey that has an ending
    ending: query.has('ending') ? (text('ending') ?? '') : null,
  }
}

// The flags of the page's own address, read the first time they are asked for and kept. Where there is no page,
// as under a test, none is set
let read: Flags | null = null
export function pageFlags(): Flags {
  if (!read) {
    const address = (globalThis as { location?: { search?: string } }).location
    read = parseFlags(address?.search ?? '')
  }
  return read
}
