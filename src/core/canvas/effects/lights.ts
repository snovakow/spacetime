// Adapted from Blue Sunset Environments: Bokeh Lights and Liquid Lights, in scripts/experiments.mjs.
// After the CodePen "Ambient Background" by mimikos, https://codepen.io/mimikos/pen/wKqyqY. None of its code is used.
// After the CodePen "Liquid Lights" by tmrDevelops, https://codepen.io/tmrDevelops/pen/rVNxVQ. None of its code is used.

import { hash, keys, part, seeded } from '../hash.ts'
import { fade, ground, reference, ticks, turned } from '../loop.ts'
import { around, copies } from '../repeat.ts'
import { clearOf, colourOf, disc, toReference } from '../tile.ts'
import type { Colours, TileOptions, TileSpec } from '../tile.ts'

// Soft lights: discs of light that drift and swell, their light added where they cross, as a haze or the inside
// of a cloud. Discs drift a whole number of widths a loop, either way or not at all, and sway on whole turns,
// so that no two move alike and the loop meets itself. A far disc is wider and softer: Blue Sunset blurred its
// far discs, and a blur is not every browser's, so here the gradient itself is soft. Liquid lights pulse in
// turn round one beat, each at its own place in it, and leave a short tail

// Liquid lights leave a trail: with no ground they fade it on black, where a trail fades out exactly, and the tile
// says it is light, which the stage lays clear where it is black. Discs leave none, and a tile of them with no
// ground is clear wherever no disc lies
export interface Options extends TileOptions {
  // Discs with a soft edge that wander, or lights that pulse and leave a short tail. Discs where left out
  readonly kind?: 'discs' | 'liquid'
  // How many lights the tile holds
  readonly count?: number
  // How large a light is, as a share of the tile's side
  readonly size?: number
}

// Blue Sunset's own colours: a disc's hue anywhere round the wheel, a liquid light's at full saturation
const ownDiscs = ['hsl(0, 80%, 60%)', 'hsl(60, 80%, 60%)', 'hsl(140, 80%, 60%)', 'hsl(200, 80%, 60%)', 'hsl(260, 80%, 60%)', 'hsl(320, 80%, 60%)']
const ownLiquid = ['hsl(10, 100%, 55%)', 'hsl(50, 100%, 55%)', 'hsl(170, 100%, 55%)', 'hsl(220, 100%, 55%)', 'hsl(290, 100%, 55%)']
// The share of solid at a disc's middle, near and far, and at a liquid light's
const nearMiddle = 0.85
const farMiddle = 0.45
const liquidMiddle = 0.9
// The share of a liquid light's tail each step takes off it: Blue Sunset's 0.04 a frame, over the two frames of
// a step
const tail = 1 - 0.96 * 0.96

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const kind = options.kind ?? 'discs'
  const liquid = kind === 'liquid'
  const count = options.count ?? (liquid ? 7 : 9)
  const share = options.size ?? (liquid ? 45 / reference : 50 / reference)
  const seed = options.seed ?? 0
  // About two in nine discs are far ones, drawn first and under the near
  const far = liquid ? 0 : Math.max(1, Math.round((count * 2) / 9))
  // What each light keeps from its hashes: where it starts, its drift, its sways' starts and its colour
  const startX = new Float64Array(count)
  const drift = new Float64Array(count)
  const swayX = new Float64Array(count)
  const swayY = new Float64Array(count)
  const swayY2 = new Float64Array(count)
  const radius = new Float64Array(count)
  const tint = new Float64Array(count)
  for (let light = 0; light < count; light++) {
    const h1 = hash(seeded(light + 1, seed), keys[0])
    const h2 = part(h1, 0)
    const h3 = part(h1, 1)
    const h4 = part(h1, 2)
    startX[light] = h1 * reference
    // Each drifts a width a loop one way, the other, or not at all
    drift[light] = Math.floor(hash(seeded(light + 1, seed), keys[1]) * 3) - 1
    swayX[light] = h4
    swayY[light] = h3
    swayY2[light] = h2
    radius[light] = share * reference * (0.36 + h3 * 1.4) * (light < far ? 1.6 : 1)
    tint[light] = h2
  }
  let palette: Colours | null = null
  let gradients: object[] = []
  const out = new Float64Array(8)
  return {
    loop,
    moves: true,
    ...(liquid && options.under === undefined ? { light: true as const } : {}),
    draw(context, size, tick, given) {
      const scale = toReference(context, size)
      const under = options.under === undefined ? undefined : colourOf(given, options.under)
      // A gradient for each colour, made once a palette: the colour at the middle, fading out to the edge
      if (given !== palette) {
        palette = given
        gradients = (options.colours ?? (liquid ? ownLiquid : ownDiscs)).map((name) => {
          const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1)
          gradient.addColorStop(0, colourOf(given, name))
          gradient.addColorStop(1, clearOf(context, colourOf(given, name)))
          return gradient
        })
      }
      if (liquid) fade(context, tail, under ?? '#000000')
      else ground(context, under)
      context.globalCompositeOperation = 'lighter'
      for (let light = 0; light < count; light++) {
        const isFar = light < far
        let x: number
        let y: number
        let r: number
        if (liquid) {
          x = startX[light] + drift[light] * (tick / loop) * reference + Math.sin(turned(tick, loop, 1, swayX[light])) * 0.16 * reference
          y = swayY[light] * reference + Math.cos(turned(tick, loop, 1, swayY2[light])) * 0.4 * reference
          // Every light swells and shrinks on one beat, spread evenly round it, so the tile's light stays level
          r = radius[light] * (1 + 0.49 * Math.sin(turned(tick, loop, 2, light / count)))
        } else {
          x = startX[light] + drift[light] * (tick / loop) * reference + Math.sin(turned(tick, loop, 1, swayX[light])) * 0.2 * reference
          y = reference / 2 + Math.cos(turned(tick, loop, 1, swayY[light])) * 0.3 * reference + Math.sin(turned(tick, loop, 2, swayY2[light])) * 0.15 * reference
          r = radius[light]
        }
        x = around(x, reference)
        y = around(y, reference)
        // A far disc's light is spread wider and so lies fainter
        context.globalAlpha = liquid ? liquidMiddle : isFar ? farMiddle : nearMiddle
        const gradient = gradients[Math.floor(tint[light] * gradients.length)]
        const places = copies(x - r, y - r, x + r, y + r, 0, reference, out)
        for (let place = 0; place < places; place++) disc(context, scale, x + out[place * 2], y + out[place * 2 + 1], r, gradient)
      }
      context.globalAlpha = 1
      context.globalCompositeOperation = 'source-over'
    },
  }
}
