import { hash, keys, seeded } from '../hash.ts'
import { ground, phase, plain, reference, ticks } from '../loop.ts'
import { around } from '../repeat.ts'
import { clearOf, colourOf, toReference } from '../tile.ts'
import type { Colours, TileOptions, TileSpec } from '../tile.ts'

// Layers that slide: skylines one behind another, each sliding across the tile at its own rate, as ridges do
// beside a road. A line is a sum of waves each a whole number of times across, so that it meets itself at the
// tile's sides, and a layer slides a whole number of widths a loop. Each layer is solid from its line down and
// fades out over the tile's last few rows, so that the bottom edge meets the top, where the ground or nothing
// is, and the tile repeats down as it does across

// One skyline, filled from its line down to the tile's bottom edge
export interface Layer {
  // By its name in the look's palette, or as CSS writes one
  readonly colour: string
  // How high its line stands, as a share of the tile's height from its bottom edge, and how far it rises and
  // falls about that, as a share of the same
  readonly height: number
  readonly rough: number
  // How many of the tile's widths it slides in one loop, to the right or, below nought, to the left: a whole
  // number, and nought for one that stands still
  readonly slide: number
}

export interface Options extends TileOptions {
  // From the furthest to the nearest
  readonly layers: readonly Layer[]
}

// The waves a line is the sum of, and how many times across the first of them goes: each further one more often
const waves = 4
// The share of the tile's height, at its bottom, that a layer fades out over, and how far above the bottom edge,
// in the reference square, it has faded out whole: the last rows are then what the first are, the ground or
// nothing, to the byte
const foot = 0.15
const gone = 4
// The places across a line is drawn through, in the reference square
const across = 128

export const tile = (options: Options): TileSpec => {
  const loop = options.loop ?? ticks
  const seed = options.seed ?? 0
  const count = options.layers.length
  // Each wave's times across, height and start, by layer, from a hash of the layer's place and the wave's. The
  // heights are shared out so that their sum is one, and a line keeps within its rough
  const times = new Float64Array(count * waves)
  const heights = new Float64Array(count * waves)
  const starts = new Float64Array(count * waves)
  for (let layer = 0; layer < count; layer++) {
    let sum = 0
    for (let wave = 0; wave < waves; wave++) {
      const index = seeded(layer * waves + wave + 1, seed)
      times[layer * waves + wave] = wave * 2 + 1 + Math.floor(hash(index, keys[0]) * 2)
      heights[layer * waves + wave] = (0.3 + hash(index, keys[1])) / (wave + 1)
      starts[layer * waves + wave] = hash(index, keys[2])
      sum += heights[layer * waves + wave]
    }
    for (let wave = 0; wave < waves; wave++) heights[layer * waves + wave] /= sum
  }
  let palette: Colours | null = null
  let fills: object[] = []
  const lineAt = (layer: number, x: number): number => {
    const { height, rough } = options.layers[layer]
    let sum = 0
    for (let wave = 0; wave < waves; wave++) {
      const at = layer * waves + wave
      sum += heights[at] * Math.sin(2 * Math.PI * (times[at] * x / reference + starts[at]))
    }
    return reference * (1 - height - rough * sum)
  }
  return {
    loop,
    moves: options.layers.some((layer) => layer.slide !== 0),
    draw(context, size, tick, given) {
      toReference(context, size)
      // A layer's fill is made once a palette: solid down to its foot, then fading out to the bottom edge
      if (given !== palette) {
        palette = given
        fills = options.layers.map((layer) => {
          const fill = context.createLinearGradient(0, reference * (1 - foot), 0, reference - gone)
          fill.addColorStop(0, colourOf(given, layer.colour))
          fill.addColorStop(1, clearOf(context, colourOf(given, layer.colour)))
          return fill
        })
      }
      ground(context, options.under === undefined ? undefined : colourOf(given, options.under))
      plain(context)
      const at = phase(tick, loop)
      for (let layer = 0; layer < count; layer++) {
        const shift = options.layers[layer].slide * at * reference
        context.fillStyle = fills[layer]
        context.beginPath()
        context.moveTo(0, reference)
        for (let place = 0; place <= across; place++) {
          const x = (place / across) * reference
          context.lineTo(x, lineAt(layer, around(x - shift, reference)))
        }
        context.lineTo(reference, reference)
        context.closePath()
        context.fill()
      }
    },
  }
}
