// Not built yet.
import { stubDrawer } from './drawer.ts'

// A spark is born of a cue, where the cue fell, and its motion is a function of the time since: nothing is kept
// of it but its birth. This file holds what a look gives a kind of cue's sparks; drawing them comes later

export interface SparkSkin {
  // A burst thrown outward, a ring that spreads on the strip, a column that rises, or a remnant: what was lost,
  // which greys and fades where it fell
  readonly shape: 'burst' | 'ring' | 'column' | 'remnant'
  // How many motes one spark throws, where its shape is made of motes
  readonly count?: number
  // The seconds it lasts
  readonly life?: number
  // How far it reaches, in the strip's units
  readonly size?: number
  // The colours it passes through from its birth to its end, each as CSS writes one
  readonly colours?: readonly string[]
}

export const sparks = stubDrawer
