// Adapted from Blue Sunset Environments: Linked Particles and Wandering Stars, in scripts/experiments.mjs.
// After the CodePen "Animated Particle Background" by MarcoGuglielmelli, https://codepen.io/MarcoGuglielmelli/pen/lLCxy. None of its code is used.
// After the CodePen "Interactive Stars" by Thibka, https://codepen.io/Thibka/pen/BRzgOM. None of its code is used.

import { hash, keys, part, seeded } from '../hash.ts'
import { fade, ground, guide, phase, reference, stepTicks, ticks, turned } from '../loop.ts'
import { around, copies, nearest } from '../repeat.ts'
import { clearOf, colourOf, disc, toReference } from '../tile.ts'
import type { Canvas2D, Colours, TileOptions, TileSpec } from '../tile.ts'

// Linked nodes: points that drift, each joined by a line to those within its reach, as a web. In a net every
// node drifts a whole width and a whole height a loop, either way or not at all, and sways on a whole turn; a
// pair is joined the nearer way, fainter the farther apart, and two soft lights wander over it on guides of
// their own. The reach is under half the tile, so a pair is out of reach before the nearer way turns about and
// no line jumps. Stars are strung along the paths of a pair of guides, the second following the first a little
// behind and swinging about its path: at each step a star is drawn where each guide is, joined by a faint line
// to where it was a step before, and the tile fades, so a fast stretch strings its stars apart and a slow one
// lays them close and bright

// Stars leave a trail: with no ground they fade it on black, where a trail fades out exactly, and the tile says it
// is light, which the stage lays clear where it is black. A net leaves none, and a tile of it with no ground is
// clear wherever nothing of it lies
export interface Options extends TileOptions {
  // A net of nodes and their lines, or stars strung along the paths of guides that wander. A net where left out
  readonly kind?: 'net' | 'stars'
  // How many nodes the tile holds
  readonly count?: number
  // How far apart two nodes may be and still be joined, as a share of the tile's side: under a half, so that no
  // line jumps from one edge to the other
  readonly reach?: number
}

// Blue Sunset's own colours: a net's lines, its nodes and its lights; and a star's line and its stars
const ownNet = ['rgb(140, 190, 255)', '#cfe4ff', 'rgba(90, 150, 255, 0.28)']
const ownStars = ['#ffffff', 'hsl(40, 80%, 88%)', 'hsl(55, 80%, 88%)', 'hsl(70, 80%, 88%)']
// A net's node and its lights, and its lines' width, in the reference square
const node = 3
const light = 240
const line = 1.2
// The stops a light's guide passes a loop, each light its own
const lightStops = [2, 3] as const
// The stops a lead guide passes a loop, how far behind it its follower goes, as a share of a loop, and how far
// the follower swings about the path, as a share of the tile
const starStops = 8
const lag = 12 / 256
const swing = 0.1
// A star's glow, and its trail a step
const glow = 14
const trail = 0.05

// A lead guide's clock, as a share of the loop: it quickens and slows on two beats that add half and three
// tenths of its pace at their peaks, and comes round to where it began once a loop, so a stretch runs from a
// fifth of its pace to nearly twice it. The beats are started a quarter turn on, so that the loop's wrap falls
// at the guide's own pace and not at its fastest, where a baked loop's last frame would run into its first by
// its widest step
function paced(at: number, start: number): number {
  return at + (0.5 * Math.sin(2 * Math.PI * (at + start))) / (2 * Math.PI) + (0.3 * Math.sin(2 * Math.PI * (3 * at + start))) / (6 * Math.PI)
}

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const stars = options.kind === 'stars'
  const count = options.count ?? (stars ? 1 : 12)
  const reach = Math.min(0.49, options.reach ?? 380 / reference) * reference
  const seed = options.seed ?? 0
  // A node's start, its whole drifts either way or none, and its sway's start
  const startX = new Float64Array(count)
  const startY = new Float64Array(count)
  const driftX = new Float64Array(count)
  const driftY = new Float64Array(count)
  const sway = new Float64Array(count)
  for (let index = 0; index < count; index++) {
    const h1 = hash(seeded(index + 1, seed), keys[0])
    startX[index] = h1
    startY[index] = hash(seeded(index + 1, seed), keys[2])
    driftX[index] = Math.floor(part(h1, 0) * 3) - 1
    driftY[index] = Math.floor(part(h1, 1) * 3) - 1
    sway[index] = part(h1, 2)
  }
  // Where each node stands at the step drawn
  const placeX = new Float64Array(count)
  const placeY = new Float64Array(count)
  let palette: Colours | null = null
  let colours: string[] = []
  let lit: object | null = null
  const out = new Float64Array(8)

  // A line from one place to another, drawn again past whichever edge it crosses
  const lineTo = (context: Canvas2D, x0: number, y0: number, x1: number, y1: number, pad: number): void => {
    const places = copies(x0, y0, x1, y1, pad, reference, out)
    for (let place = 0; place < places; place++) {
      context.beginPath()
      context.moveTo(x0 + out[place * 2], y0 + out[place * 2 + 1])
      context.lineTo(x1 + out[place * 2], y1 + out[place * 2 + 1])
      context.stroke()
    }
  }
  const dotAt = (context: Canvas2D, x: number, y: number, r: number, pad: number): void => {
    const places = copies(x - r, y - r, x + r, y + r, pad, reference, out)
    for (let place = 0; place < places; place++) {
      context.beginPath()
      context.arc(x + out[place * 2], y + out[place * 2 + 1], r, 0, 2 * Math.PI)
      context.fill()
    }
  }
  // A guide of a pair at a tick: the lead, or its follower a little behind and swinging about its path
  const pairGuide = (tick: number, pair: number, follower: boolean, axis: 0 | 1): number => {
    const at = phase(tick, loop)
    const key = keys[axis] + pair * 7.13 + seed
    if (!follower) return guide(starStops * paced(at, pair * 0.37 + 0.25), starStops, key, reference)
    const behind = guide(starStops * paced(at - lag, pair * 0.37 + 0.25), starStops, key, reference)
    return around(behind + Math.sin(turned(tick, loop, axis === 0 ? 1 : 2, pair * 0.25 + axis * 0.14)) * swing * reference, reference)
  }

  return {
    loop,
    moves: true,
    ...(stars && options.under === undefined ? { light: true as const } : {}),
    draw(context, size, tick, given) {
      const scale = toReference(context, size)
      const under = options.under === undefined ? undefined : colourOf(given, options.under)
      if (given !== palette) {
        palette = given
        colours = (options.colours ?? (stars ? ownStars : ownNet)).map((name) => colourOf(given, name))
        if (!stars) {
          const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1)
          gradient.addColorStop(0, colours[2 % colours.length])
          gradient.addColorStop(1, clearOf(context, colours[2 % colours.length]))
          lit = gradient
        }
      }
      if (stars) {
        fade(context, trail, under ?? '#000000')
        context.globalCompositeOperation = 'lighter'
        context.lineWidth = 1
        for (let pair = 0; pair < count; pair++) {
          for (let second = 0; second < 2; second++) {
            const follower = second === 1
            const x = pairGuide(tick, pair, follower, 0)
            const y = pairGuide(tick, pair, follower, 1)
            const lastX = pairGuide(tick - stepTicks, pair, follower, 0)
            const lastY = pairGuide(tick - stepTicks, pair, follower, 1)
            context.shadowBlur = 0
            context.globalAlpha = 0.3
            context.strokeStyle = colours[0]
            lineTo(context, lastX, lastY, lastX + nearest(lastX, x, reference), lastY + nearest(lastY, y, reference), 1)
            // A star's size and colour, by a hash of its tick, so that a slow stretch's stars differ
            const h = hash(tick + pair * 1000 + second * 500 + 1, keys[second])
            context.globalAlpha = 1
            context.shadowBlur = glow * scale
            context.shadowColor = 'rgba(255, 255, 255, 0.9)'
            context.fillStyle = colours[(1 + Math.floor(h * (colours.length - 1))) % colours.length]
            dotAt(context, x, y, 1.5 + h * 3, glow)
          }
        }
        context.shadowBlur = 0
        context.globalCompositeOperation = 'source-over'
        return
      }
      ground(context, under)
      const gradient = lit
      if (gradient) {
        for (let index = 0; index < 2; index++) {
          const at = lightStops[index] * phase(tick, loop)
          const x = guide(at, lightStops[index], keys[index * 2] + seed, reference)
          const y = guide(at, lightStops[index], keys[index * 2 + 1] + seed, reference)
          const places = copies(x - light, y - light, x + light, y + light, 0, reference, out)
          for (let place = 0; place < places; place++) disc(context, scale, x + out[place * 2], y + out[place * 2 + 1], light, gradient)
        }
      }
      for (let index = 0; index < count; index++) {
        placeX[index] = around(startX[index] * reference + driftX[index] * phase(tick, loop) * reference + Math.sin(turned(tick, loop, 1, sway[index])) * 0.05 * reference, reference)
        placeY[index] = around(startY[index] * reference + driftY[index] * phase(tick, loop) * reference + Math.cos(turned(tick, loop, 1, sway[index])) * 0.05 * reference, reference)
      }
      context.lineWidth = line
      context.strokeStyle = colours[0]
      for (let first = 0; first < count; first++) {
        for (let second = first + 1; second < count; second++) {
          const dx = nearest(placeX[first], placeX[second], reference)
          const dy = nearest(placeY[first], placeY[second], reference)
          const apart = dx * dx + dy * dy
          if (apart >= reach * reach) continue
          context.globalAlpha = 1 - apart / (reach * reach)
          lineTo(context, placeX[first], placeY[first], placeX[first] + dx, placeY[first] + dy, line)
        }
      }
      context.globalAlpha = 1
      context.fillStyle = colours[1 % colours.length]
      for (let index = 0; index < count; index++) dotAt(context, placeX[index], placeY[index], node, 0)
    },
  }
}
