import assert from 'node:assert/strict'
import { test } from 'node:test'
import { difference, loopBound, seam, seamBound, wrap } from './measure.ts'

// A square of pixels whose every channel is the value a function gives at its column and row
function square(size: number, value: (column: number, row: number) => number): Uint8Array {
  const pixels = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) pixels.fill(value(column, row), (row * size + column) * 4, (row * size + column) * 4 + 4)
  }
  return pixels
}

await test('a tile that repeats has a seam within the bound, and one cut at an edge has a seam past it', () => {
  const size = 64
  const wave = (column: number, row: number): number => Math.round(127 + 100 * Math.sin((2 * Math.PI * column) / size) * Math.cos((4 * Math.PI * row) / size))
  assert.ok(seam(square(size, wave), size) <= seamBound)
  // A ramp across: every neighbouring pair differs by about 4, and the seam by 252
  const ramp = square(size, (column) => column * 4)
  assert.ok(seam(ramp, size) > 10)
  // A ramp down cuts the rows' seam alone, and the wider seam is the one given
  assert.ok(seam(square(size, (_, row) => row * 4), size) > 10)
  // A flat tile has no seam, and a seam as wide as a step inside the tile reads within the bound: a tile flat
  // but for its first column, whose step to the next is as wide as its seam, or two flat halves
  assert.equal(seam(square(size, () => 9), size), 0)
  assert.equal(seam(square(size, (column) => (column === 0 ? 200 : 9)), size) <= seamBound, true)
  assert.equal(seam(square(size, (column) => (column < size / 2 ? 9 : 200)), size), 1)
})

await test('a frame against the frame a loop later is 0 where the two are the same, and the mean difference where not', () => {
  const a = square(8, (column, row) => column * 10 + row)
  assert.equal(difference(a, a.slice()), loopBound)
  const b = a.slice()
  b[0] += 64
  assert.equal(difference(a, b), 64 / a.length)
  assert.throws(() => difference(a, new Uint8Array(4)))
})

await test("a baked loop's wrap reads against its widest step, and a loop that jumps at its wrap reads past 1", () => {
  const size = 4
  const count = 8
  const smooth = new Uint8Array(size * size * 4 * count)
  const jumps = new Uint8Array(size * size * 4 * count)
  for (let frame = 0; frame < count; frame++) {
    smooth.fill(Math.round(100 + 50 * Math.sin((2 * Math.PI * frame) / count)), frame * size * size * 4, (frame + 1) * size * size * 4)
    jumps.fill(frame * 10, frame * size * size * 4, (frame + 1) * size * size * 4)
  }
  assert.ok(wrap(smooth, size, count) <= 1)
  assert.equal(wrap(jumps, size, count), 7)
})
