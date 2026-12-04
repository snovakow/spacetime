// Not built yet.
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

// The flags of an address's query, each at its default where the query does not set it
export const parseFlags: (search: string) => Flags = () => {
  throw new Error('The flags are not built yet.')
}
