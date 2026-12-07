// Adapted from Blue Sunset Environments: Colorful Ribbons, in scripts/experiments.mjs.
// After the CodePen "Colorful Ribbons" by tsuhre, https://codepen.io/tsuhre/pen/BYbjyg. None of its code is used.

import { hash, keys, part, seeded } from '../hash.ts'
import { fade, reference, ticks, turned } from '../loop.ts'
import { around, copies } from '../repeat.ts'
import { colourOf, toReference } from '../tile.ts'
import type { Colours, TileOptions, TileSpec } from '../tile.ts'

// Ribbons: bands of a few strands each, curves that sway by sines of the tile's clock, their light added, as
// light on water or standing in a cavity. A strand runs from its height at the left side to a height halfway
// that moves and back to the first at the right side, with the same slope at either side, so it meets itself
// across the tile; its colour runs from one to the next and back, for the same reason. Each sway turns a whole
// number of times a loop, and the tile fades a share a step, so a ribbon leaves a trail that has faded out
// inside it

// With no ground it fades its trails on black, where a trail fades out exactly, and its tile says it is light: the
// stage lays it clear where it is black, as solid as its brightest channel elsewhere
export interface Options extends TileOptions {
  // How many ribbons cross the tile, and how many strands each has
  readonly count?: number
  readonly strands?: number
  // How wide a strand is drawn, as a share of the tile's side
  readonly width?: number
}

// Blue Sunset's own colours: hues round the wheel, each ribbon running from its own to the next
const own = ['hsl(0, 90%, 50%)', 'hsl(90, 90%, 50%)', 'hsl(180, 90%, 50%)', 'hsl(270, 90%, 50%)']
// The gap between a ribbon's strands, and how far its curve swings and its middle rises and falls, in the
// reference square
const gap = 5
const swing = 85
const rise = 70
// How far a ribbon's own height sways, in the reference square
const drift = 60
// A strand's share of solid
const solid = 0.45
// A ribbon's trail: Blue Sunset's 0.14 a frame, over the two frames of a step
const trail = 1 - 0.86 * 0.86

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const count = options.count ?? 6
  const strands = options.strands ?? 3
  const width = (options.width ?? 1.4 / reference) * reference
  const seed = options.seed ?? 0
  const h1 = new Float64Array(count)
  const h2 = new Float64Array(count)
  const h3 = new Float64Array(count)
  for (let ribbon = 0; ribbon < count; ribbon++) {
    h1[ribbon] = hash(seeded(ribbon + 1, seed), keys[0])
    h2[ribbon] = part(h1[ribbon], 0)
    h3[ribbon] = part(h1[ribbon], 1)
  }
  let palette: Colours | null = null
  let strokes: object[] = []
  const out = new Float64Array(8)
  return {
    loop,
    moves: true,
    ...(options.under === undefined ? { light: true as const } : {}),
    draw(context, size, tick, given) {
      toReference(context, size)
      const under = options.under === undefined ? '#000000' : colourOf(given, options.under)
      // A ribbon's stroke, made once a palette: its colour to the next and back again across the tile
      if (given !== palette) {
        palette = given
        const named = (options.colours ?? own).map((name) => colourOf(given, name))
        strokes = []
        for (let ribbon = 0; ribbon < count; ribbon++) {
          const first = Math.floor(h1[ribbon] * named.length)
          const stroke = context.createLinearGradient(0, 0, reference, 0)
          stroke.addColorStop(0, named[first])
          stroke.addColorStop(0.5, named[(first + 1) % named.length])
          stroke.addColorStop(1, named[first])
          strokes.push(stroke)
        }
      }
      fade(context, trail, under)
      context.globalCompositeOperation = 'lighter'
      context.globalAlpha = solid
      context.lineWidth = width
      context.lineCap = 'butt'
      for (let ribbon = 0; ribbon < count; ribbon++) {
        const y = around(h2[ribbon] * reference + Math.sin(turned(tick, loop, 1, h3[ribbon])) * drift, reference)
        const a = Math.sin(turned(tick, loop, 1, h1[ribbon])) * swing
        const b = Math.cos(turned(tick, loop, -1, h2[ribbon])) * swing
        const m = Math.sin(turned(tick, loop, 2, h3[ribbon])) * rise
        context.strokeStyle = strokes[ribbon]
        // A ribbon reaches as far down as its strands and its swings carry it, and is drawn again past an edge
        const reach = swing + rise + gap * strands + width
        const places = copies(reference / 2, y - reach, reference / 2, y + reach, 0, reference, out)
        for (let place = 0; place < places; place++) {
          const down = out[place * 2 + 1]
          for (let strand = 0; strand < strands; strand++) {
            const lift = y + down + strand * gap
            const middle = lift + m
            context.beginPath()
            context.moveTo(0, lift)
            context.bezierCurveTo(reference / 6, lift + a, reference / 3, middle - b, reference / 2, middle)
            context.bezierCurveTo((reference * 2) / 3, middle + b, (reference * 5) / 6, lift - a, reference, lift)
            context.stroke()
          }
        }
      }
      context.globalAlpha = 1
      context.globalCompositeOperation = 'source-over'
    },
  }
}
