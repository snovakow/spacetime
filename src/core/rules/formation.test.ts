import assert from 'node:assert/strict'
import test from 'node:test'
import { merge, ranks } from './formation.ts'

const worth = (units: Uint32Array): number => units.reduce((sum, drawn, rank) => sum + drawn * merge ** rank, 0)
const total = (units: Uint32Array): number => units.reduce((sum, drawn) => sum + drawn, 0)

await test('ranks keep the count', () => {
  const units = new Uint32Array(8)
  for (const most of [1, 7, 100, 1500]) {
    for (let count = 0; count <= 60000; count += count < 3200 ? 1 : 97) {
      const drawn = ranks(count, most, units)
      assert.equal(worth(units), count, `${count} at most ${most}`)
      assert.equal(drawn, total(units), `${count} at most ${most}`)
    }
  }
  for (const count of [123_456, 1_000_000, 987_654_321, 14_999_999_999]) {
    ranks(count, 1500, units)
    assert.equal(worth(units), count)
  }
})

await test('up to the most that may be drawn, every unit stands for one', () => {
  const units = new Uint32Array(8)
  for (const count of [0, 1, 30, 1499, 1500]) {
    assert.equal(ranks(count, 1500, units), count)
    assert.deepEqual([...units], [count, 0, 0, 0, 0, 0, 0, 0])
  }
})

await test('past the most, tens merge a rank up, and only as many as it takes to fit', () => {
  const units = new Uint32Array(8)
  assert.equal(ranks(1501, 1500, units), 1492)
  assert.deepEqual([...units], [1491, 1, 0, 0, 0, 0, 0, 0])
  assert.equal(ranks(20000, 1500, units), 1496)
  assert.deepEqual([...units], [0, 1440, 56, 0, 0, 0, 0, 0])
  for (let count = 1501; count <= 2_000_000; count += 131) {
    const drawn = ranks(count, 1500, units)
    assert.ok(drawn <= 1500 && drawn > 1500 - (merge - 1), `${count} draws ${drawn}`)
  }
})

await test('a count is whole, and never below none', () => {
  const units = new Uint32Array(4)
  assert.equal(ranks(12.9, 100, units), 12)
  assert.equal(ranks(-5, 100, units), 0)
  assert.deepEqual([...units], [0, 0, 0, 0])
})

await test('with too few ranks, the last takes what is left', () => {
  const units = [0, 0]
  assert.equal(ranks(5000, 100, units), 500)
  assert.deepEqual(units, [0, 500])
})
