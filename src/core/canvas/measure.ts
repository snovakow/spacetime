// The measures a tile is held to: the difference across each of its seams against the difference between
// neighbouring columns, and a frame against the frame one loop later. They are handed pixels, four bytes to a
// pixel and a row after another, and name no type of the browser's

// A seam passes where it is no wider than the widest difference between two neighbouring columns, or rows,
// inside the tile; a loop where the frame a loop later is the same to the byte
export const seamBound = 1
export const loopBound = 0

// The mean difference, per channel from 0 to 255, between two columns of a square of pixels, or with down two
// rows
function between(pixels: ArrayLike<number>, size: number, a: number, b: number, down: boolean): number {
  let sum = 0
  for (let along = 0; along < size; along++) {
    const first = down ? (a * size + along) * 4 : (along * size + a) * 4
    const second = down ? (b * size + along) * 4 : (along * size + b) * 4
    for (let channel = 0; channel < 4; channel++) sum += Math.abs(pixels[first + channel] - pixels[second + channel])
  }
  return sum / (size * 4)
}

// How wide one seam is, across or down: the difference between the last column and the first, which meet
// where the tile meets its copy, over the widest difference between neighbouring columns inside it. 0 where the
// two meet with no difference, and no more than 1 where the seam reads as any other pair of neighbours
function seamOf(pixels: ArrayLike<number>, size: number, down: boolean): number {
  let widest = 0
  for (let place = 0; place + 1 < size; place++) widest = Math.max(widest, between(pixels, size, place, place + 1, down))
  const across = between(pixels, size, size - 1, 0, down)
  if (across === 0) return 0
  return widest === 0 ? Infinity : across / widest
}

// The wider of a square tile's two seams, by seamOf
export function seam(pixels: ArrayLike<number>, size: number): number {
  return Math.max(seamOf(pixels, size, false), seamOf(pixels, size, true))
}

// The mean difference per channel, from 0 to 255, between two pictures of one size: a frame and the frame one
// loop later, which a loop that meets itself makes 0
export function difference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) throw new Error('Two pictures of different sizes cannot be measured against each other.')
  let sum = 0
  for (let place = 0; place < a.length; place++) sum += Math.abs(a[place] - b[place])
  return a.length === 0 ? 0 : sum / a.length
}

// How a baked loop's last frame runs into its first: their difference over the widest difference between two
// neighbouring frames inside the loop. No more than 1 where the loop's wrap reads as any other step. The frames
// lie one after another, each size by size
export function wrap(frames: Uint8Array, size: number, count: number): number {
  const length = size * size * 4
  const frameOf = (index: number): Uint8Array => frames.subarray(index * length, (index + 1) * length)
  let widest = 0
  for (let index = 0; index + 1 < count; index++) widest = Math.max(widest, difference(frameOf(index), frameOf(index + 1)))
  const across = difference(frameOf(count - 1), frameOf(0))
  if (across === 0) return 0
  return widest === 0 ? Infinity : across / widest
}
