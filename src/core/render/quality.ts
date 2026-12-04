// Not built yet.

// Quality is plain data and one rule, and imports no package, so its arithmetic is tested. A tier is one of three
// settings of everything that costs a frame. Until the three are built there is one, full, which draws every
// body, and nothing steps away from it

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

// What a tier sets. Until the three are built every tier is the full one
export const qualityOf: (tier: Tier) => Quality = () => full

// The first guess at a device's tier, which the governor then corrects by measured frame time
export const guessTier: (device: Device) => Tier = () => 'full'

// The governor's rule: the tier to step to from this one at this mean frame time, or null to stay
export const nextTier: (tier: Tier, meanFrameSeconds: number) => Tier | null = () => null
