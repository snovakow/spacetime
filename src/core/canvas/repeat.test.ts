import assert from 'node:assert/strict'
import { test } from 'node:test'
import { around, copies, nearest } from './repeat.ts'

await test('a place is taken round a size, from either side', () => {
  assert.equal(around(5, 100), 5)
  assert.equal(around(105, 100), 5)
  assert.equal(around(-5, 100), 95)
  assert.equal(around(-205, 100), 95)
  assert.equal(around(100, 100), 0)
  assert.equal(around(0, 100), 0)
})

await test('the nearer way runs through an edge where that is shorter', () => {
  assert.equal(nearest(10, 20, 100), 10)
  assert.equal(nearest(20, 10, 100), -10)
  assert.equal(nearest(90, 10, 100), 20)
  assert.equal(nearest(10, 90, 100), -20)
  for (let from = 0; from < 100; from += 7) {
    for (let to = 0; to < 100; to += 3) {
      const way = nearest(from, to, 100)
      assert.ok(way >= -50 && way < 50)
      assert.equal(around(from + way, 100), to)
    }
  }
})

await test('a shape is drawn again from the opposite edge wherever it crosses one, and once where it does not', () => {
  const out = new Float64Array(8)
  const pairs = (count: number): number[][] => Array.from({ length: count }, (_, at) => [out[at * 2], out[at * 2 + 1]])
  assert.deepEqual(pairs(copies(40, 40, 60, 60, 5, 100, out)), [[0, 0]])
  assert.deepEqual(pairs(copies(2, 50, 2, 50, 5, 100, out)), [[0, 0], [100, 0]])
  assert.deepEqual(pairs(copies(98, 50, 98, 50, 5, 100, out)), [[0, 0], [-100, 0]])
  assert.deepEqual(pairs(copies(50, 99, 50, 99, 3, 100, out)), [[0, 0], [0, -100]])
  assert.deepEqual(pairs(copies(1, 1, 1, 1, 2, 100, out)), [[0, 0], [100, 0], [0, 100], [100, 100]])
  assert.deepEqual(pairs(copies(90, -4, 110, 4, 0, 100, out)), [[0, 0], [-100, 0], [0, 100], [-100, 100]])
})

await test('every pixel a shape covers past an edge is covered again inside the tile by one of its copies', () => {
  const out = new Float64Array(8)
  for (let x = -20; x <= 120; x += 9) {
    for (let y = -20; y <= 120; y += 11) {
      const count = copies(x - 6, y - 6, x + 6, y + 6, 0, 100, out)
      for (let dx = -6; dx <= 6; dx += 3) {
        for (let dy = -6; dy <= 6; dy += 3) {
          const px = around(x + dx, 100)
          const py = around(y + dy, 100)
          let covered = false
          for (let at = 0; at < count; at++) {
            const cx = x + dx + out[at * 2]
            const cy = y + dy + out[at * 2 + 1]
            if (cx >= 0 && cx < 100 && cy >= 0 && cy < 100 && cx === px && cy === py) covered = true
          }
          assert.ok(covered, `the point (${x + dx}, ${y + dy}) of a shape at (${x}, ${y})`)
        }
      }
    }
  }
})
