// Quality is plain data and one rule, and imports no package, so its arithmetic is tested. A tier is one of three
// settings of everything that costs a frame: phone, mid and full. A first guess picks one from what the page
// can read of the device, the governor corrects it by the frame times it measures, and a setting or the page's
// address pins it. The rules hold a level's whole horde at every tier, so a tier changes what is drawn and
// never how a run goes

export type Tier = 'phone' | 'mid' | 'full'

// What a tier sets
export interface Quality {
  // The most pixels of the device drawn for one of the page's
  readonly pixelRatio: number
  // Shadows as a map fitted to the strip in view, as discs under the crowd, or none
  readonly shadows: 'map' | 'discs' | 'none'
  // The pipeline: whether only emitters glow, and the most nodes of a look's own drawn over that, in the order
  // the look names them. Each is a pass over the whole picture
  readonly pipeline: { readonly bloom: boolean; readonly nodes: number }
  // A factor on the counts of a look's scenery, 1 at the most
  readonly scenery: number
  // Where the crowd's bands fall, as lengths of strip from the rig's own place: up to near a full shape is drawn
  // and up to middle a simpler one, with a sprite past it. nearCap is the most instances the near band holds for
  // one skin, the nearest beyond it taking the middle shape
  readonly bands: { readonly near: number; readonly middle: number; readonly nearCap: number }
  // How many of the near band's instances take morph targets
  readonly poses: number
  // How many squads are drawn in step on a skeleton of their own
  readonly squads: number
  // Tiles: drawn live or played from a baked loop, and the pixels a side of a look's first moving tile and of
  // its second
  readonly tiles: { readonly live: boolean; readonly size: number; readonly second: number }
  // How many instances draw a horde. Past it the far band draws one sprite for every few bodies. The rules hold
  // every body whatever this is
  readonly instances: number
  // The mean time of a frame, in seconds, over which the governor steps down a tier, and under which it steps up
  readonly governor: { readonly down: number; readonly up: number }
}

// What the first guess at a tier reads of the device, each as the page finds it and 0 where it cannot
export interface Device {
  // The processor's cores
  readonly cores: number
  // The device's memory, in gibibytes
  readonly memory: number
  // The pixels of its screen, counted as the device counts them
  readonly pixels: number
  // Whether its first pointer is a finger
  readonly touch: boolean
  // Whether the renderer started on WebGPU
  readonly webgpu: boolean
}

// A frame is timed from one to the next, so on a screen that draws sixty a second a tier that keeps up reads a
// sixtieth, and one that misses a frame in every so many reads that much more. A tier is stepped up from only
// where next to none are missed, one in thirty at the most. The tiers below full are stepped down from later
// than full is, since each step takes more of the picture away
const keepsUp = 1 / 58

// The phone tier is what a phone draws at sixty frames a second where it can: the fewest pixels, the crowd's
// simpler shapes sooner, no squads, tiles played from a loop baked once, and a horde drawn by no more instances
// than a phone's GPU takes in its stride. It still glows, since the glow is what several looks are made of, and
// draws one node of a look's own over it. Nothing lies under it, so nothing steps down from it
const phone: Quality = Object.freeze({
  pixelRatio: 1.5,
  shadows: 'discs',
  pipeline: Object.freeze({ bloom: true, nodes: 1 }),
  scenery: 0.4,
  bands: Object.freeze({ near: 20, middle: 45, nearCap: 500 }),
  poses: 100,
  squads: 0,
  tiles: Object.freeze({ live: false, size: 256, second: 128 }),
  instances: 2500,
  governor: Object.freeze({ down: Infinity, up: keepsUp }),
})

// The mid tier stands between the two: every pixel the full tier draws, with about two thirds of what the full
// tier lays round the strip and half its poses, squads and nodes, live tiles at half the size, and every body
// of a horde drawn
const mid: Quality = Object.freeze({
  pixelRatio: 2,
  shadows: 'map',
  pipeline: Object.freeze({ bloom: true, nodes: 2 }),
  scenery: 0.7,
  bands: Object.freeze({ near: 25, middle: 60, nearCap: 1000 }),
  poses: 200,
  squads: 2,
  tiles: Object.freeze({ live: true, size: 512, second: 512 }),
  instances: Infinity,
  governor: Object.freeze({ down: 1 / 45, up: keepsUp }),
})

// The full tier draws everything. Nothing lies over it, so nothing steps up from it
const full: Quality = Object.freeze({
  pixelRatio: 2,
  shadows: 'map',
  pipeline: Object.freeze({ bloom: true, nodes: 4 }),
  scenery: 1,
  bands: Object.freeze({ near: 30, middle: 70, nearCap: 1500 }),
  poses: 400,
  squads: 4,
  tiles: Object.freeze({ live: true, size: 1024, second: 1024 }),
  instances: Infinity,
  governor: Object.freeze({ down: 1 / 50, up: 0 }),
})

const qualities: Readonly<Record<Tier, Quality>> = { phone, mid, full }
// The tiers from the least to the most, which is the order the governor steps through
const order: readonly Tier[] = ['phone', 'mid', 'full']

// What a tier sets
export const qualityOf: (tier: Tier) => Quality = (tier) => qualities[tier]

// A screen of this many pixels or more, on a device held in the hand, is taken for a tablet's
const tabletPixels = 4_000_000
// The cores a device has from which it is taken to draw more than the least: a device that cannot say reads 0
const manyCores = 8
// The memory, in gibibytes, under which a device that says how much it has is taken for a small one
const smallMemory = 8

// The first guess at a device's tier, which the governor then corrects by measured frame time. A large device
// has many cores and does not say it has little memory. A device held in the hand is a phone, unless its screen
// is a tablet's and it is large; any other is drawn in full where it started on WebGPU and is large, and in the
// middle tier otherwise
export const guessTier: (device: Device) => Tier = (device) => {
  const large = device.cores >= manyCores && !(device.memory > 0 && device.memory < smallMemory)
  if (device.touch) return large && device.pixels >= tabletPixels ? 'mid' : 'phone'
  return large && device.webgpu ? 'full' : 'mid'
}

// The governor's rule: the tier to step to from this one at this mean frame time, or null to stay. A mean over
// the tier's own time steps down one tier, and one under its other time steps up one; between the two, and
// where there is no tier to step to or nothing was measured, it stays
export const nextTier: (tier: Tier, meanFrameSeconds: number) => Tier | null = (tier, meanFrameSeconds) => {
  if (!(meanFrameSeconds > 0)) return null
  const { down, up } = qualities[tier].governor
  const place = order.indexOf(tier)
  if (meanFrameSeconds > down) return place > 0 ? order[place - 1] : null
  if (meanFrameSeconds < up) return place < order.length - 1 ? order[place + 1] : null
  return null
}
