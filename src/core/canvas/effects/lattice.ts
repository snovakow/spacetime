// Adapted from Blue Sunset Environments: Neon Hex Paths, in scripts/experiments.mjs.
// After the CodePen "Neon Hexagon Patterns" by towc, https://codepen.io/towc/pen/mJzOWJ. None of its code is used.

import { hash, keys, seeded } from '../hash.ts'
import { fade, reference, ticks } from '../loop.ts'
import { copies } from '../repeat.ts'
import { colourOf, toReference } from '../tile.ts'
import type { Colours, TileOptions, TileSpec } from '../tile.ts'

// Walkers on a lattice: points that walk a triangular lattice in sixths of a turn and leave glowing paths
// behind them, as traces on a floor. A walker takes a step every four ticks, each keeping its heading half the
// time and turning a sixth either way the rest. Its walk is drawn from hashes once, and is closed: the second
// half of a loop's steps are the first half's, in order, each turned about, so the walker ends the loop where it
// began and the path it draws is a loop of its own. It never turns back within a half, and where the halves meet
// it may turn two sixths either way, or back. The lattice is a whole number of steps across and a whole, even
// number of rows down, a little taller or shorter than a true one, so it meets itself at the tile's edges. The
// step under way is drawn from where it began as far as it has reached, a saturated line with a glow, and the
// tile fades a share a step, so a path's tail has faded out inside the loop

// With no ground it fades its trails on black, where a trail fades out exactly, and its tile says it is light: the
// stage lays it clear where it is black, as solid as its brightest channel elsewhere
export interface Options extends TileOptions {
  // How many walkers the tile holds
  readonly walkers?: number
  // How many of the lattice's steps cross the tile: a whole number, so that the lattice meets itself at the
  // tile's edges
  readonly across?: number
  // How wide a path is drawn, as a share of the tile's side
  readonly width?: number
}

// Blue Sunset's own colours: saturated hues round the wheel
const own = ['hsl(0, 100%, 65%)', 'hsl(45, 100%, 65%)', 'hsl(120, 100%, 65%)', 'hsl(180, 100%, 65%)', 'hsl(230, 100%, 65%)', 'hsl(290, 100%, 65%)']
// The ticks a step of the lattice takes
const every = 4
// The share of the steps that keep straight on
const keep = 0.5
// A path's glow, in the reference square
const blur = 10
// The share of its light each step takes off a path
const trail = 0.06
// The six headings, in half columns across and rows down: a whole column across is two half columns, and a
// sixth of a turn moves one half column and one row
const columnsOf = [2, 1, -1, -2, -1, 1] as const
const rowsOf = [0, 1, 1, 0, -1, -1] as const

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const walkers = options.walkers ?? 6
  const across = Math.max(2, Math.round(options.across ?? 32))
  // The rows nearest a true lattice's height, an even number so the lattice's alternate rows meet across the edge
  const rows = 2 * Math.max(1, Math.round(across / Math.sqrt(3)))
  const width = (options.width ?? 3 / reference) * reference
  const seed = options.seed ?? 0
  const steps = loop / every
  const half = steps / 2
  // Each walker's headings, a loop of them, and where each step begins, in half columns and rows. A half column
  // is a column's width over two, and a place's half column and row are both even or both odd
  const headings = new Uint8Array(walkers * steps)
  const startColumn = new Float64Array(walkers * (steps + 1))
  const startRow = new Float64Array(walkers * (steps + 1))
  const tint = new Float64Array(walkers)
  for (let walker = 0; walker < walkers; walker++) {
    const index = seeded(walker + 1, seed)
    let row = Math.floor(hash(index, keys[1]) * rows)
    let column = Math.floor(hash(index, keys[0]) * across) * 2 + (row % 2)
    let heading = Math.floor(hash(index, keys[4]) * 6)
    tint[walker] = hash(index, keys[3])
    for (let step = 0; step < steps; step++) {
      if (step > 0 && step < half) {
        // Straight on, or a sixth either way, by a hash of the walker and the step
        const turn = Math.round((hash(seeded(walker * 1000 + step, seed), keys[0]) * 2 - 1) * (0.5 / keep))
        heading = (heading + Math.max(-1, Math.min(1, turn)) + 6) % 6
      } else if (step >= half) heading = (headings[walker * steps + step - half] + 3) % 6
      headings[walker * steps + step] = heading
      startColumn[walker * (steps + 1) + step] = column
      startRow[walker * (steps + 1) + step] = row
      column += columnsOf[heading]
      row += rowsOf[heading]
    }
    startColumn[walker * (steps + 1) + steps] = column
    startRow[walker * (steps + 1) + steps] = row
  }
  const columnWidth = reference / across
  const rowHeight = reference / rows
  let palette: Colours | null = null
  let colours: string[] = []
  const out = new Float64Array(8)
  return {
    loop,
    moves: true,
    ...(options.under === undefined ? { light: true as const } : {}),
    draw(context, size, tick, given) {
      const scale = toReference(context, size)
      const under = options.under === undefined ? '#000000' : colourOf(given, options.under)
      if (given !== palette) {
        palette = given
        colours = (options.colours ?? own).map((name) => colourOf(given, name))
      }
      fade(context, trail, under)
      context.globalCompositeOperation = 'lighter'
      context.lineWidth = width
      context.lineCap = 'round'
      context.shadowBlur = blur * scale
      // The step under way, and how far along it this tick has reached: the whole of it on its last tick
      const step = Math.floor(tick / every) % steps
      const reached = ((tick % every) + 2) / every
      for (let walker = 0; walker < walkers; walker++) {
        const colour = colours[Math.floor(tint[walker] * colours.length)]
        context.strokeStyle = colour
        context.shadowColor = colour
        const heading = headings[walker * steps + step]
        // Taken round the lattice, which the tile holds once
        const column = ((startColumn[walker * (steps + 1) + step] % (2 * across)) + 2 * across) % (2 * across)
        const row = ((startRow[walker * (steps + 1) + step] % rows) + rows) % rows
        const x0 = (column / 2) * columnWidth
        const y0 = row * rowHeight
        const x1 = x0 + (columnsOf[heading] / 2) * columnWidth * reached
        const y1 = y0 + rowsOf[heading] * rowHeight * reached
        const places = copies(x0, y0, x1, y1, width + blur, reference, out)
        for (let place = 0; place < places; place++) {
          context.beginPath()
          context.moveTo(x0 + out[place * 2], y0 + out[place * 2 + 1])
          context.lineTo(x1 + out[place * 2], y1 + out[place * 2 + 1])
          context.stroke()
        }
      }
      context.shadowBlur = 0
      context.globalCompositeOperation = 'source-over'
    },
  }
}
