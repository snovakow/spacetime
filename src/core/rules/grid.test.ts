import assert from 'node:assert/strict'
import test from 'node:test'
import { cellSide, createGrid, gridOf } from './grid.ts'
import { createRandom } from './random.ts'
import type { Crowd } from './world.ts'
import { createCrowd, spawn } from './world.ts'

const length = 120
const width = 8

// A crowd scattered over the strip, with some of it standing off every edge
function scattered(many: number, seed: number): Crowd {
  const random = createRandom(seed)
  const crowd = createCrowd(many)
  for (let row = 0; row < many; row++) spawn(crowd, random.between(-6, length + 6), random.between(-width / 2 - 2, width / 2 + 2))
  return crowd
}

const apart = (crowd: Crowd, row: number, s: number, x: number): number => Math.hypot(crowd.s[row] - s, crowd.x[row] - x)

// The rows within reach of a place, found by looking through the whole crowd
function throughAll(crowd: Crowd, s: number, x: number, reach: number): number[] {
  const found: number[] = []
  for (let row = 0; row < crowd.count; row++) if (apart(crowd, row, s, x) <= reach) found.push(row)
  return found
}

await test('the rows within reach of a place are the ones found by looking through the whole crowd', () => {
  const crowd = scattered(900, 5)
  const grid = createGrid(length, width, crowd.capacity)
  grid.fill(crowd)
  const random = createRandom(9)
  const out = new Int32Array(crowd.capacity)
  let found = 0
  for (let ask = 0; ask < 400; ask++) {
    const s = random.between(-8, length + 8)
    const x = random.between(-width / 2 - 3, width / 2 + 3)
    const reach = random.between(0, 4)
    const count = grid.within(s, x, reach, out)
    assert.deepEqual([...out.subarray(0, count)].sort((a, b) => a - b), throughAll(crowd, s, x, reach), `at ${s}, ${x} within ${reach}`)
    found += count
  }
  assert.ok(found > 1000, `only ${found} rows were found in all, which tests little`)
})

await test('the nearest row within reach is the nearest of the whole crowd, and none where none is in reach', () => {
  const crowd = scattered(400, 6)
  const grid = createGrid(length, width, crowd.capacity)
  grid.fill(crowd)
  const random = createRandom(10)
  let none = 0
  for (let ask = 0; ask < 400; ask++) {
    const s = random.between(-8, length + 8)
    const x = random.between(-width / 2 - 3, width / 2 + 3)
    const reach = random.between(0, 2)
    const inReach = throughAll(crowd, s, x, reach)
    const nearest = grid.nearest(s, x, reach)
    if (inReach.length === 0) {
      assert.equal(nearest, -1)
      none += 1
    } else assert.equal(apart(crowd, nearest, s, x), Math.min(...inReach.map((row) => apart(crowd, row, s, x))))
  }
  assert.ok(none > 20 && none < 380, `${none} of 400 places had nothing in reach`)
})

await test('what stands off the strip is laid at its edge, and found from there', () => {
  const crowd = createCrowd(4)
  spawn(crowd, -30, 0)
  spawn(crowd, length + 50, 9)
  spawn(crowd, 60, -40)
  const grid = createGrid(length, width, crowd.capacity)
  grid.fill(crowd)
  assert.equal(grid.nearest(-30.2, 0.1, 0.5), 0)
  assert.equal(grid.nearest(length + 50, 9, 0.5), 1)
  assert.equal(grid.nearest(60.3, -40, 0.5), 2)
  assert.equal(grid.nearest(60, 0, 3), -1)
})

await test('no more rows are written than the list holds', () => {
  const crowd = createCrowd(50)
  for (let row = 0; row < 50; row++) spawn(crowd, 10 + row * 0.01, 0)
  const grid = createGrid(length, width, crowd.capacity)
  grid.fill(crowd)
  const out = new Int32Array(8).fill(-1)
  assert.equal(grid.within(10, 0, 2, out), 8)
  assert.ok(out.every((row) => row >= 0 && row < 50))
  assert.equal(new Set(out).size, 8)
  assert.equal(grid.within(10, 0, 2, new Int32Array(64)), 50)
})

await test('a grid filled anew holds the crowd as it stands now', () => {
  const crowd = createCrowd(3)
  spawn(crowd, 10, 0)
  spawn(crowd, 20, 1)
  const grid = createGrid(length, width, crowd.capacity)
  const out = new Int32Array(3)
  assert.equal(grid.within(10, 0, 1, out), 0)
  assert.equal(grid.nearest(10, 0, 1), -1)
  grid.fill(crowd)
  assert.equal(grid.nearest(10, 0, 1), 0)
  crowd.s[0] = 80
  spawn(crowd, 10.2, 0.2)
  grid.fill(crowd)
  assert.equal(grid.nearest(10, 0, 1), 2)
  assert.equal(grid.nearest(80, 0, 1), 0)
  crowd.count = 0
  grid.fill(crowd)
  assert.equal(grid.within(10, 0, 100, out), 0)
})

await test('cells of another size find the same rows', () => {
  const crowd = scattered(300, 12)
  const out = new Int32Array(crowd.capacity)
  for (const side of [0.25, cellSide, 3, 500]) {
    const grid = createGrid(length, width, crowd.capacity, side)
    grid.fill(crowd)
    const count = grid.within(60, 1, 5, out)
    assert.deepEqual([...out.subarray(0, count)].sort((a, b) => a - b), throughAll(crowd, 60, 1, 5), `cells of ${side}`)
  }
})

await test('a crowd keeps the one grid made for it', () => {
  const strip = { length, width, walls: [] }
  const crowd = createCrowd(10)
  const other = createCrowd(10)
  assert.equal(gridOf(crowd, strip), gridOf(crowd, strip))
  assert.notEqual(gridOf(crowd, strip), gridOf(other, strip))
  spawn(crowd, 5, 0)
  gridOf(crowd, strip).fill(crowd)
  assert.equal(gridOf(crowd, strip).nearest(5, 0, 1), 0)
  assert.equal(gridOf(other, strip).nearest(5, 0, 1), -1)
})
