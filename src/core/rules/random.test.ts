import assert from 'node:assert/strict'
import test from 'node:test'
import { createRandom } from './random.ts'

const draws = (seed: number, many: number): number[] => {
  const random = createRandom(seed)
  return Array.from({ length: many }, () => random.next())
}

await test('one seed gives one run of draws, and another seed another', () => {
  assert.deepEqual(draws(7, 1000), draws(7, 1000))
  assert.notDeepEqual(draws(7, 20), draws(8, 20))
  assert.equal(new Set([1, 2, 3, 4, 5].map((seed) => draws(seed, 1)[0])).size, 5)
})

await test('the draws of a seed are fixed, so a result once reported stays that seed\'s', () => {
  assert.deepEqual(draws(1, 4), [0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741])
  assert.deepEqual(draws(2, 2), [0.7342509443406016, 0.32499843230471015])
  assert.deepEqual(draws(0, 2), [0.26642920868471265, 0.0003297457005828619])
})

await test('a draw is from 0 up to, and never, 1, and the draws are spread evenly', () => {
  const all = draws(11, 100_000)
  assert.ok(all.every((draw) => draw >= 0 && draw < 1))
  const mean = all.reduce((sum, draw) => sum + draw, 0) / all.length
  assert.ok(Math.abs(mean - 0.5) < 0.005, `the mean is ${mean}`)
  const tenths = new Array<number>(10).fill(0)
  for (const draw of all) tenths[Math.floor(draw * 10)] += 1
  assert.ok(tenths.every((held) => Math.abs(held - 10_000) < 400), tenths.join(' '))
})

await test('a number between two bounds, and a whole number below a bound', () => {
  const random = createRandom(3)
  const seen = new Set<number>()
  for (let draw = 0; draw < 2000; draw++) {
    const between = random.between(-2, 5)
    assert.ok(between >= -2 && between < 5)
    const whole = random.whole(6)
    assert.ok(Number.isInteger(whole) && whole >= 0 && whole < 6)
    seen.add(whole)
  }
  assert.deepEqual([...seen].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5])
  assert.equal(createRandom(3).between(4, 4), 4)
})

await test('a seed is taken as a whole number of thirty-two bits', () => {
  assert.deepEqual(draws(1.9, 5), draws(1, 5))
  assert.deepEqual(draws(1 + 2 ** 32, 5), draws(1, 5))
  assert.deepEqual(draws(-1, 5), draws(2 ** 32 - 1, 5))
})
