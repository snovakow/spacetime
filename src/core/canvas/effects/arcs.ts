import { hash, keys, part, seeded } from '../hash.ts'
import { ground, reference, ticks } from '../loop.ts'
import { copies } from '../repeat.ts'
import { colourOf, toReference } from '../tile.ts'
import type { Canvas2D, Colours, TileOptions, TileSpec } from '../tile.ts'

// Arcs that branch: forks of light that strike across the tile and are gone. A strike is a flash, so the tile
// keeps the limit on flashes by its own arithmetic: its strikes are spread evenly round the loop, at most one
// every twenty-one ticks, so that no second holds more than three, and where motion is stilled it holds one
// frame, of the first strike as it fades. Each strike's shape is drawn from hashes once: a trunk from a place to
// another, its middle pushed aside again and again by halves, and forks that leave it and are pushed aside the
// same way. A strike is brightest as it begins and fades over a few steps, a saturated glow with a pale core

export interface Options extends TileOptions {
  // How many strikes a loop holds, the limit on flashes allowing
  readonly strikes?: number
  // How many times an arc may fork
  readonly forks?: number
  // How wide an arc's trunk is drawn, as a share of the tile's side
  readonly width?: number
}

// The ticks of the loop each strike is given at the least. Spread evenly, and each moved to the even tick it
// begins on, which is all a tile is drawn for, strikes come twenty ticks apart or more and three at the most in
// any sixty ticks, a second
export const apart = 21
// The ticks a strike shows for, fading from its first
export const life = 10
// The ticks after the first strike begins that a tile stilled holds at
export const stilled = 2
// Blue Sunset has no arcs; these are the colours of a strike of light in a storm: its glow, and its core
const own = ['#b8d8ff', '#ffffff']
// How many times a trunk's middle is pushed aside, and a fork's
const trunkDepth = 5
const forkDepth = 4
// A strike's glow, in the reference square
const blur = 14

// The most strikes a loop may hold
export function allowed(loop: number): number {
  return Math.floor(loop / apart)
}

// The tick each strike begins at: evenly round the loop, each on an even tick, the first half a spacing in, so
// that no strike begins as the loop comes round, where a baked loop's last frame would run into its first by
// a flash
export function onsets(strikes: number, loop: number): number[] {
  const count = Math.max(0, Math.min(Math.round(strikes), allowed(loop)))
  return Array.from({ length: count }, (_, strike) => 2 * Math.floor(((strike + 0.5) * loop) / (2 * count)))
}

// How bright a strike is at a tick, from 1 as it begins to nought once its life has passed, for a strike that
// began at a tick of a loop
export function brightness(tick: number, onset: number, loop: number): number {
  const age = (((tick - onset) % loop) + loop) % loop
  return age >= life ? 0 : Math.pow(1 - age / life, 1.5)
}

// The places of a jagged line from one place to another, its middle pushed aside by a share of its length again
// and again by halves, written from a start in out: 2 ** depth + 1 places, across then down. hashed salts it
function jagged(out: Float64Array, start: number, x0: number, y0: number, x1: number, y1: number, depth: number, hashed: number): void {
  const last = 2 ** depth
  out[start] = x0
  out[start + 1] = y0
  out[start + last * 2] = x1
  out[start + last * 2 + 1] = y1
  let index = 1
  for (let span = last; span > 1; span /= 2) {
    for (let from = 0; from < last; from += span) {
      const to = from + span
      const middle = from + span / 2
      const ax = out[start + from * 2]
      const ay = out[start + from * 2 + 1]
      const bx = out[start + to * 2]
      const by = out[start + to * 2 + 1]
      // Pushed square to the line, either way, by up to a quarter of its length
      const push = (hash(hashed + index++, keys[3]) - 0.5) * 0.5
      out[start + middle * 2] = (ax + bx) / 2 - (by - ay) * push
      out[start + middle * 2 + 1] = (ay + by) / 2 + (bx - ax) * push
    }
  }
}

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const begins = onsets(options.strikes ?? allowed(loop), loop)
  const forks = Math.max(0, Math.round(options.forks ?? 3))
  const width = (options.width ?? 3 / reference) * reference
  const seed = options.seed ?? 0
  const trunkPlaces = 2 ** trunkDepth + 1
  const forkPlaces = 2 ** forkDepth + 1
  const each = trunkPlaces + forks * forkPlaces
  // Every strike's places, a trunk and its forks one after another, and the box round them
  const places = new Float64Array(begins.length * each * 2)
  const boxes = new Float64Array(begins.length * 4)
  for (let strike = 0; strike < begins.length; strike++) {
    const index = seeded(strike + 1, seed) * 97
    const h = hash(index, keys[0])
    const x0 = h * reference
    const y0 = part(h, 0) * reference
    const angle = part(h, 1) * 2 * Math.PI
    const length = reference * (0.3 + part(h, 2) * 0.25)
    const start = strike * each * 2
    jagged(places, start, x0, y0, x0 + Math.cos(angle) * length, y0 + Math.sin(angle) * length, trunkDepth, index)
    for (let fork = 0; fork < forks; fork++) {
      const f = hash(index + fork + 50, keys[1])
      // A fork leaves the trunk from a place along its middle, turned off it by twenty to fifty degrees either way
      const from = 4 + Math.floor(f * (trunkPlaces - 8))
      const fx = places[start + from * 2]
      const fy = places[start + from * 2 + 1]
      const turn = ((20 + part(f, 0) * 30) * Math.PI) / 180
      const off = angle + (part(f, 1) < 0.5 ? -turn : turn)
      const reach = length * (0.25 + part(f, 2) * 0.2)
      jagged(places, start + (trunkPlaces + fork * forkPlaces) * 2, fx, fy, fx + Math.cos(off) * reach, fy + Math.sin(off) * reach, forkDepth, index + fork * 40 + 100)
    }
    let left = Infinity
    let top = Infinity
    let right = -Infinity
    let bottom = -Infinity
    for (let place = 0; place < each; place++) {
      left = Math.min(left, places[start + place * 2])
      right = Math.max(right, places[start + place * 2])
      top = Math.min(top, places[start + place * 2 + 1])
      bottom = Math.max(bottom, places[start + place * 2 + 1])
    }
    boxes.set([left, top, right, bottom], strike * 4)
  }
  let palette: Colours | null = null
  let colours: string[] = []
  const out = new Float64Array(8)
  // One jagged line of a strike, from its first place, moved by an offset
  const stroke = (context: Canvas2D, start: number, count: number, dx: number, dy: number): void => {
    context.beginPath()
    context.moveTo(places[start] + dx, places[start + 1] + dy)
    for (let place = 1; place < count; place++) context.lineTo(places[start + place * 2] + dx, places[start + place * 2 + 1] + dy)
    context.stroke()
  }
  return {
    loop,
    moves: true,
    still: begins.length > 0 ? begins[0] + stilled : 0,
    draw(context, size, tick, given) {
      const scale = toReference(context, size)
      if (given !== palette) {
        palette = given
        colours = (options.colours ?? own).map((name) => colourOf(given, name))
      }
      ground(context, options.under === undefined ? undefined : colourOf(given, options.under))
      context.globalCompositeOperation = 'lighter'
      context.lineCap = 'round'
      context.lineJoin = 'round'
      for (let strike = 0; strike < begins.length; strike++) {
        const bright = brightness(tick, begins[strike], loop)
        if (bright === 0) continue
        context.globalAlpha = bright
        const start = strike * each * 2
        const count = copies(boxes[strike * 4], boxes[strike * 4 + 1], boxes[strike * 4 + 2], boxes[strike * 4 + 3], width + blur, reference, out)
        for (let place = 0; place < count; place++) {
          const dx = out[place * 2]
          const dy = out[place * 2 + 1]
          // The glow, then the pale core over it, the forks thinner than the trunk
          context.shadowBlur = blur * scale
          context.shadowColor = colours[0]
          context.strokeStyle = colours[0]
          context.lineWidth = width
          stroke(context, start, trunkPlaces, dx, dy)
          context.lineWidth = width * 0.6
          for (let fork = 0; fork < forks; fork++) stroke(context, start + (trunkPlaces + fork * forkPlaces) * 2, forkPlaces, dx, dy)
          context.shadowBlur = 0
          context.strokeStyle = colours[1 % colours.length]
          context.lineWidth = width * 0.35
          stroke(context, start, trunkPlaces, dx, dy)
        }
      }
      context.globalAlpha = 1
      context.shadowBlur = 0
      context.globalCompositeOperation = 'source-over'
    },
  }
}
