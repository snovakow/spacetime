import type { Picture } from './atlas.ts'
import { clearOf } from './tile.ts'
import type { Canvas2D } from './tile.ts'

// Stamps are small pictures drawn once and laid many times: a glow, or a star. Each is a Picture, so that an
// atlas takes one as it takes a glyph

// The three stars, copied as they are from Blue Sunset Environments, each with the share of the stars it is drawn
// for. They are named by address and are not imports, so that the build serves them beside the page and no file
// that names them reaches a picture when its arithmetic is tested
export const stars = [
  { name: 'blue', url: new URL('./stars/star_blue.png', import.meta.url), share: 0.5 },
  { name: 'gold', url: new URL('./stars/star_gold.png', import.meta.url), share: 0.3 },
  { name: 'red', url: new URL('./stars/star_red.png', import.meta.url), share: 0.2 },
] as const

// The pixels a side each star was drawn at
export const starSize = 128

// The stars' pictures, by the order of stars, each null until it has loaded. They are asked for the first time
// a star is wanted, and kept for the page's life
const loaded: (object | null)[] = [null, null, null]
let loading: Promise<void> | null = null

// Starts the stars loading, where they have not been asked for, and says when every one of them can be drawn. A
// page that bakes a loop of stars waits for this first, since a star asked for before it has loaded is left out
export function loadStars(): Promise<void> {
  loading ??= Promise.all(
    stars.map(async (one, index) => {
      const image = new Image()
      image.src = one.url.href
      await image.decode()
      loaded[index] = image
    }),
  ).then(() => undefined)
  return loading
}

// A star's picture, by its place in stars, or null until it has loaded
export function starPicture(index: number): object | null {
  return loaded[index]
}

// A star laid as a stamp this many pixels a side: nothing until its picture has loaded
export function star(index: number, side: number): Picture {
  return {
    width: side,
    height: side,
    draw(context: Canvas2D, x: number, y: number) {
      const picture = loaded[index]
      if (picture) context.drawImage(picture, x, y, side, side)
    },
  }
}

// A soft glow this many pixels a side in a colour, as CSS writes one, its middle solid and its edge clear: drawn
// as a gradient, since a canvas's blur is not every browser's
export function glow(colour: string, side: number): Picture {
  return {
    width: side,
    height: side,
    draw(context: Canvas2D, x: number, y: number) {
      const middle = side / 2
      const gradient = context.createRadialGradient(x + middle, y + middle, 0, x + middle, y + middle, middle)
      gradient.addColorStop(0, colour)
      gradient.addColorStop(1, clearOf(context, colour))
      context.fillStyle = gradient
      context.fillRect(x, y, side, side)
    },
  }
}
