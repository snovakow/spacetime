import assert from 'node:assert/strict'
import { test } from 'node:test'
import { admits, bytes, cap, mebibyte, total } from './budget.ts'

await test('a texture holds four bytes a pixel a layer, and its mip chain a third more, down to a pixel', () => {
  assert.equal(bytes(1, 1), 4)
  assert.equal(bytes(2, 1), 16 + 4)
  assert.equal(bytes(4, 1, false), 64)
  assert.equal(bytes(4, 1), 64 + 16 + 4)
  assert.equal(bytes(256, 64, false), 16 * mebibyte)
  assert.equal(bytes(256, 64), 64 * 4 * (65536 + 16384 + 4096 + 1024 + 256 + 64 + 16 + 4 + 1))
  assert.ok(Math.abs(bytes(256, 64) / mebibyte - 21.33) < 0.01)
  assert.ok(Math.abs(bytes(128, 64) / mebibyte - 5.33) < 0.01)
  assert.ok(Math.abs(bytes(1024) / mebibyte - 5.33) < 0.01)
  assert.equal(bytes(1024, 1, false), 4 * mebibyte)
})

await test("a look's tiles keep to 32 MiB, and a set over it is refused", () => {
  assert.equal(cap, 32 * mebibyte)
  const first = { size: 256, layers: 64 }
  const second = { size: 128, layers: 64 }
  // The phone tier's two baked loops, 26.7 MiB with their chains
  assert.ok(admits([first], second))
  assert.ok(total([first, second]) <= cap)
  // A second loop as large as the first would hold 42.7 MiB
  assert.equal(admits([first], first), false)
  // Live tiles 1,024 across hold 5.3 MiB each with their chains: six fit, a few bytes under the cap, and a
  // seventh would pass it
  const live = { size: 1024, layers: 1 }
  assert.ok(admits([live, live], live))
  assert.ok(admits([live, live, live, live, live], live))
  assert.equal(admits([live, live, live, live, live, live], live), false)
  assert.equal(admits([], { size: 4096, layers: 1 }), false)
  assert.ok(admits([], first, 22 * mebibyte))
  assert.equal(admits([], first, 21 * mebibyte), false)
})
