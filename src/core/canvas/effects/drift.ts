// Adapted from Blue Sunset Environments: Falling Stars, in scripts/experiments.mjs.
// After the CodePen "Heart Particles" by at80, https://codepen.io/at80/pen/tqdmv. None of its code is used.

import { hash, keys, part, seeded } from '../hash.ts'
import { ground, phase, reference, ticks, turned } from '../loop.ts'
import { around, copies } from '../repeat.ts'
import { loadStars, starPicture, stars } from '../stamp.ts'
import { clearOf, colourOf, toReference } from '../tile.ts'
import type { Colours, TileOptions, TileSpec } from '../tile.ts'

// Stamps that fall and drift: one small picture laid many times, each falling, swaying and turning at its own
// pace, as snow or a field of stars. Stars come in the kit's three pictures, each its share of the count; a
// glow is a soft round light in the tile's colours. Each falls the tile's height a whole number of times a loop,
// sways and turns a whole number of times, and twinkles on a beat of its own, its light added over what it
// crosses

export interface Options extends TileOptions {
  // What is laid: the kit's stars, each in its share, or a soft glow in the tile's colours. Stars where left out
  readonly stamps?: 'stars' | 'glow'
  // How many the tile holds
  readonly count?: number
  // How large one is drawn, as a share of the tile's side
  readonly size?: number
  // How many of the tile's heights each falls in one loop: a whole number, and nought for a field that only
  // sways and twinkles
  readonly fall?: number
}

// The glows' own colours, where none are given: the stars' own hues
const own = ['rgb(200, 230, 255)', 'rgb(255, 245, 210)', 'rgb(255, 225, 215)']
// How far a stamp sways across, in the reference square
const sway = 30

export const tile = (options: Options = {}): TileSpec => {
  const loop = options.loop ?? ticks
  const glows = options.stamps === 'glow'
  const count = options.count ?? 30
  const side = (options.size ?? 18 / reference) * reference
  const fall = Math.round(options.fall ?? 1)
  const seed = options.seed ?? 0
  // A star is asked for as soon as a tile of stars is made, so that it may have loaded by the time the tile is
  // first drawn. A step drawn before it has loaded leaves it out
  if (!glows) void loadStars()
  // Which stamp each is, by the stars' shares: the first half blue, the next three tenths gold, the rest red
  const kind = new Uint8Array(count)
  const x = new Float64Array(count)
  const y = new Float64Array(count)
  const swayStart = new Float64Array(count)
  const scale = new Float64Array(count)
  const spin = new Float64Array(count)
  const solid = new Float64Array(count)
  const twinkle = new Float64Array(count)
  const beat = new Float64Array(count)
  let blue = Math.round(count * stars[0].share)
  let gold = Math.round(count * stars[1].share)
  for (let index = 0; index < count; index++) {
    kind[index] = blue > 0 ? 0 : gold > 0 ? 1 : 2
    if (kind[index] === 0) blue--
    else if (kind[index] === 1) gold--
    // Hashed apart from the other kinds' stamps
    const h1 = hash(seeded(index + kind[index] * 1000 + 1, seed), keys[0])
    const h2 = part(h1, 0)
    const h3 = part(h1, 1)
    const h4 = part(h1, 2)
    x[index] = h1 * reference
    y[index] = h3 * reference
    swayStart[index] = h2
    scale[index] = 0.6 + h2
    // Blue Sunset's turn of under a degree a frame either way comes to under a turn a loop: a whole turn either
    // way, or none
    spin[index] = Math.round(h4 * 2) - 1
    solid[index] = 0.55 + h1 * 0.45
    // Its twinkle: two to six degrees a frame there, one to four whole turns a loop here
    twinkle[index] = 1 + Math.floor(h2 * 4)
    beat[index] = h3
  }
  let palette: Colours | null = null
  let gradients: object[] = []
  const out = new Float64Array(8)
  const reach = (side / 2) * 1.6 * Math.SQRT2
  return {
    loop,
    moves: true,
    draw(context, size, tick, given) {
      const pixels = toReference(context, size)
      if (glows && given !== palette) {
        palette = given
        gradients = (options.colours ?? own).map((name) => {
          const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1)
          gradient.addColorStop(0, colourOf(given, name))
          gradient.addColorStop(1, clearOf(context, colourOf(given, name)))
          return gradient
        })
      }
      ground(context, options.under === undefined ? undefined : colourOf(given, options.under))
      context.globalCompositeOperation = 'lighter'
      const fallen = phase(tick, loop) * reference * fall
      for (let index = 0; index < count; index++) {
        const picture = glows ? gradients[kind[index] % gradients.length] : starPicture(kind[index])
        if (!picture) continue
        const at = around(x[index] + Math.sin(turned(tick, loop, 1, swayStart[index])) * sway, reference)
        const down = around(y[index] + fallen, reference)
        context.globalAlpha = solid[index] * (0.65 + 0.35 * Math.sin(turned(tick, loop, twinkle[index], beat[index])))
        const places = copies(at - reach, down - reach, at + reach, down + reach, 0, reference, out)
        for (let place = 0; place < places; place++) {
          // A glow's gradient was made with a radius of one, so its transform carries it to the stamp's
          const s = scale[index] * pixels * (glows ? side / 2 : 1)
          const angle = turned(tick, loop, spin[index])
          const cos = Math.cos(angle) * s
          const sin = Math.sin(angle) * s
          context.setTransform(cos, sin, -sin, cos, (at + out[place * 2]) * pixels, (down + out[place * 2 + 1]) * pixels)
          if (glows) {
            context.fillStyle = picture
            context.beginPath()
            context.arc(0, 0, 1, 0, 2 * Math.PI)
            context.fill()
          } else context.drawImage(picture, -side / 2, -side / 2, side, side)
        }
      }
      context.setTransform(pixels, 0, 0, pixels, 0, 0)
      context.globalAlpha = 1
      context.globalCompositeOperation = 'source-over'
    },
  }
}
