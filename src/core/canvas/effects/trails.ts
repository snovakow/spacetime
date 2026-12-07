// Adapted from Blue Sunset Environments: Drifting Trails and Swarming Trails, in scripts/experiments.mjs.
// After the CodePen "Orbital Trails" by jackrugile, https://codepen.io/jackrugile/pen/DGenc. None of its code is used.

import { hash, keys, part, seeded } from '../hash.ts'
import { fade, guide, phase, reference, stepTicks, ticks, turned } from '../loop.ts'
import { around, copies } from '../repeat.ts'
import { colourOf, toReference } from '../tile.ts'
import type { Canvas2D, Colours, TileOptions, TileSpec } from '../tile.ts'

// Trails by fading, with light added: particles that leave what they drew to fade behind them, as threads of
// gas or dust. Each step fades the tile, then draws every particle a dot where it is, its light added where it
// crosses another's. Drifting particles go together a whole width a loop and sway across their way on one beat
// that runs over the tile as a wave. Swirls turn about a guide that never rests, a whole number of turns a
// loop, each step drawn in a few parts with the tile faded between, so a trail is dots that overlap and fade
// smoothly along its length

// With no ground it fades its trails on black, where a trail fades out exactly, and its tile says it is light: the
// stage lays it clear where it is black, as solid as its brightest channel elsewhere
export interface Options extends TileOptions {
  // Particles that drift together, or swirls of them on orbits about a guide that wanders. Drifting where left
  // out
  readonly kind?: 'drift' | 'swirl'
  // How many particles the tile holds
  readonly count?: number
  // The share of a trail's light that each step takes off it. Whatever is given, a trail has faded out inside
  // the loop
  readonly fade?: number
}

// Blue Sunset's own colours: hues from red through to blue
const own = ['hsl(0, 90%, 60%)', 'hsl(48, 90%, 60%)', 'hsl(96, 90%, 60%)', 'hsl(144, 90%, 60%)', 'hsl(192, 90%, 60%)', 'hsl(240, 90%, 60%)']
// A dot's radius in the reference square
const dot = 2.4
// A drift's sway across its way, and the hashed share more, in the reference square
const sway = [30.6, 6.8] as const
// The parts a swirl's step is drawn in, each faded from the last
const parts = 4
// How many stops a swirl's guide passes in a loop
const stops = 4
// A trail's fade a step where none is given: Blue Sunset's 0.08 a frame over a step's two frames for a drift,
// and for a swirl 0.04 a part, three parts a frame
const ownFade = { drift: 1 - 0.92 * 0.92, swirl: 1 - Math.pow(0.96, 3 * stepTicks) }
// The least a step may fade a trail by, so that a trail of full light has faded out well inside a loop of 256
// ticks: a hundred and twenty-eight steps, of which this leaves a level of light after some ninety
const least = 0.06

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const swirl = options.kind === 'swirl'
  const count = options.count ?? (swirl ? 48 : 96)
  const seed = options.seed ?? 0
  const step = Math.max(least, options.fade ?? (swirl ? ownFade.swirl : ownFade.drift))
  // The fade of a swirl's part, which compounds to the step's over its parts
  const share = swirl ? 1 - Math.pow(1 - step, 1 / parts) : step
  // What each particle keeps from its hashes
  const a = new Float64Array(count)
  const b = new Float64Array(count)
  const c = new Float64Array(count)
  const turns = new Float64Array(count)
  const tint = new Float64Array(count)
  for (let particle = 0; particle < count; particle++) {
    const h1 = hash(seeded(particle + 1, seed), keys[0])
    tint[particle] = h1
    if (swirl) {
      // An orbit's radius, and its start round it. A wide orbit turns once a loop and a narrow one up to twice,
      // so that no dot outruns the dots of its own trail
      a[particle] = 28 + part(h1, 0) * 0.46 * reference
      b[particle] = part(h1, 1)
      turns[particle] = a[particle] < 200 ? 1 + Math.floor(part(h1, 2) * 2) : 1
    } else {
      // Where it starts, across and down, and how far it sways
      a[particle] = hash(seeded(particle + 1, seed), keys[1])
      b[particle] = hash(seeded(particle + 1, seed), keys[2])
      c[particle] = sway[0] + part(h1, 1) * sway[1]
    }
  }
  let palette: Colours | null = null
  let colours: string[] = []
  const out = new Float64Array(8)
  // A dot at a place, drawn again past whichever edge it crosses
  const dotAt = (context: Canvas2D, x: number, y: number): void => {
    const places = copies(x, y, x, y, dot + 1, reference, out)
    for (let place = 0; place < places; place++) {
      context.beginPath()
      context.arc(x + out[place * 2], y + out[place * 2 + 1], dot, 0, 2 * Math.PI)
      context.fill()
    }
  }
  return {
    loop,
    moves: true,
    ...(options.under === undefined ? { light: true as const } : {}),
    draw(context, size, tick, given) {
      toReference(context, size)
      const under = options.under === undefined ? '#000000' : colourOf(given, options.under)
      if (given !== palette) {
        palette = given
        colours = (options.colours ?? own).map((name) => colourOf(given, name))
      }
      if (!swirl) {
        fade(context, share, under)
        context.globalCompositeOperation = 'lighter'
        const along = phase(tick, loop) * reference
        for (let particle = 0; particle < count; particle++) {
          context.fillStyle = colours[Math.floor(tint[particle] * colours.length)]
          // Its sway's place on the beat is where it starts across, a whole turn a width, so neighbours sway
          // together and the sway runs over the field as a wave
          const across = Math.sin(turned(tick, loop, 1, a[particle])) * c[particle]
          dotAt(context, around(a[particle] * reference + along, reference), around(b[particle] * reference + across, reference))
        }
        context.globalCompositeOperation = 'source-over'
        return
      }
      for (let at = 0; at < parts; at++) {
        fade(context, share, under)
        context.globalCompositeOperation = 'lighter'
        // The instant this part draws, the last of them the step's own tick
        const instant = tick - stepTicks * (1 - (at + 1) / parts)
        const stop = stops * phase(instant, loop)
        const gx = guide(stop, stops, keys[0] + seed, reference)
        const gy = guide(stop, stops, keys[1] + seed, reference)
        // Two swirls: one about the guide, and one half a tile over and down from it turning the other way
        for (let swirled = 0; swirled < 2; swirled++) {
          const x = gx + swirled * (reference / 2)
          const y = gy + swirled * (reference / 2)
          const way = swirled === 0 ? 1 : -1
          for (let particle = 0; particle < count; particle++) {
            context.fillStyle = colours[Math.floor(tint[particle] * colours.length)]
            const angle = way * turned(instant, loop, turns[particle], b[particle])
            const r = a[particle]
            dotAt(context, around(x + Math.cos(angle) * r, reference), around(y + Math.sin(angle) * r * 0.62, reference))
          }
        }
        context.globalCompositeOperation = 'source-over'
      }
    },
  }
}
