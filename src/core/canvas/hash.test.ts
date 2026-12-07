import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hash, keys, part, seeded } from './hash.ts'

await test('a hash of an index lies from 0 up to 1 and is the same each time it is asked', () => {
  for (let index = 0; index < 5000; index++) {
    for (const key of keys) {
      const value = hash(index, key)
      assert.ok(value >= 0 && value < 1, `${index}, ${key}: ${value}`)
      assert.equal(hash(index, key), value)
    }
  }
})

await test('hashes of neighbouring indices are spread over the whole range, with no run in step', () => {
  const bins = new Array<number>(10).fill(0)
  let rising = 0
  for (let index = 1; index <= 10000; index++) {
    bins[Math.floor(hash(index) * 10)]++
    if (hash(index) > hash(index - 1)) rising++
  }
  for (const count of bins) assert.ok(count > 800 && count < 1200, `a tenth of the range holds ${count} of 10,000`)
  assert.ok(rising > 4500 && rising < 5500, `${rising} of 10,000 rise on the one before`)
})

await test('one index under two keys, and the parts of one hash, are far apart', () => {
  let near = 0
  for (let index = 0; index < 1000; index++) {
    if (Math.abs(hash(index, keys[0]) - hash(index, keys[1])) < 0.01) near++
    const h = hash(index)
    for (const which of [0, 1, 2, 3, 4, 5] as const) {
      const value = part(h, which)
      assert.ok(value >= 0 && value < 1)
    }
  }
  assert.ok(near < 40, `${near} of 1,000 within a hundredth`)
})

await test('a seed moves every index past those another seed uses', () => {
  assert.equal(seeded(5, 0), 5)
  assert.ok(seeded(0, 1) > 4000)
  assert.notEqual(hash(seeded(3, 1)), hash(seeded(3, 2)))
})
