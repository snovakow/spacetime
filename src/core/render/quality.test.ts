import assert from 'node:assert/strict'
import test from 'node:test'
import { guessTier, nextTier, qualityOf } from './quality.ts'
import type { Device, Quality, Tier } from './quality.ts'

const tiers: readonly Tier[] = ['phone', 'mid', 'full']

// Every number a tier sets, by its name, with the two that are not numbers left out
function numbers(quality: Quality): Record<string, number> {
  return {
    pixelRatio: quality.pixelRatio,
    'pipeline.nodes': quality.pipeline.nodes,
    scenery: quality.scenery,
    'bands.near': quality.bands.near,
    'bands.middle': quality.bands.middle,
    'bands.nearCap': quality.bands.nearCap,
    poses: quality.poses,
    squads: quality.squads,
    'tiles.size': quality.tiles.size,
    'tiles.second': quality.tiles.second,
    instances: quality.instances,
    'governor.down': quality.governor.down,
    'governor.up': quality.governor.up,
  }
}

// Every key a value holds, with a dot for one inside another
function keys(value: object, under = ''): string[] {
  return Object.entries(value).flatMap(([name, held]) => (typeof held === 'object' && held !== null ? keys(held, `${under}${name}.`) : [`${under}${name}`]))
}

await test('every tier sets every field', () => {
  const fields = ['pixelRatio', 'shadows', 'pipeline.bloom', 'pipeline.nodes', 'scenery', 'bands.near', 'bands.middle', 'bands.nearCap', 'poses', 'squads', 'tiles.live', 'tiles.size', 'tiles.second', 'instances', 'governor.down', 'governor.up']
  for (const tier of tiers) {
    const quality = qualityOf(tier)
    assert.deepEqual(keys(quality).sort(), [...fields].sort(), tier)
    for (const [name, value] of Object.entries(numbers(quality))) {
      assert.equal(typeof value, 'number', `${tier} ${name}`)
      assert.ok(!Number.isNaN(value) && value >= 0, `${tier} ${name} is ${value}`)
    }
    assert.ok(['map', 'discs', 'none'].includes(quality.shadows), tier)
    assert.equal(typeof quality.pipeline.bloom, 'boolean', tier)
    assert.equal(typeof quality.tiles.live, 'boolean', tier)
    // What is counted is a whole number, or has no end
    for (const name of ['pipeline.nodes', 'bands.nearCap', 'poses', 'squads', 'tiles.size', 'tiles.second', 'instances']) {
      const value = numbers(quality)[name]
      assert.ok(value === Infinity || Number.isInteger(value), `${tier} ${name} is ${value}`)
    }
    assert.ok(quality.scenery > 0 && quality.scenery <= 1, tier)
    assert.ok(quality.bands.near > 0 && quality.bands.near < quality.bands.middle, tier)
    assert.ok(quality.tiles.second <= quality.tiles.size, tier)
  }
})

await test('a tier is one object, the same each time it is asked for, and cannot be written to', () => {
  for (const tier of tiers) {
    const quality = qualityOf(tier)
    assert.equal(qualityOf(tier), quality)
    for (const part of [quality, quality.pipeline, quality.bands, quality.tiles, quality.governor]) assert.ok(Object.isFrozen(part), tier)
  }
})

await test('the pixel ratio is capped at 2, and at 1.5 at the phone tier', () => {
  assert.equal(qualityOf('phone').pixelRatio, 1.5)
  for (const tier of tiers) assert.ok(qualityOf(tier).pixelRatio <= 2 && qualityOf(tier).pixelRatio >= 1, tier)
})

await test('the tiers are as the looks and the kit are built for', () => {
  // Squads in step: none at the phone tier, two at mid, four at full
  assert.deepEqual(tiers.map((tier) => qualityOf(tier).squads), [0, 2, 4])
  // Tiles: a baked loop 256 across with a second 128 across at the phone tier, live at 512 at mid and 1,024 at full
  assert.deepEqual(tiers.map((tier) => qualityOf(tier).tiles), [{ live: false, size: 256, second: 128 }, { live: true, size: 512, second: 512 }, { live: true, size: 1024, second: 1024 }])
  // A horde is drawn by at most 2,500 instances at the phone tier, and whole above it
  assert.deepEqual(tiers.map((tier) => qualityOf(tier).instances), [2500, Infinity, Infinity])
  // Discs under the crowd at the phone tier, a fitted map above it
  assert.deepEqual(tiers.map((tier) => qualityOf(tier).shadows), ['discs', 'map', 'map'])
  // The glow is the pipeline's base at every tier
  assert.deepEqual(tiers.map((tier) => qualityOf(tier).pipeline.bloom), [true, true, true])
})

await test('the full tier is as it was released', () => {
  assert.deepEqual(qualityOf('full'), {
    pixelRatio: 2,
    shadows: 'map',
    pipeline: { bloom: true, nodes: 4 },
    scenery: 1,
    bands: { near: 30, middle: 70, nearCap: 1500 },
    poses: 400,
    squads: 4,
    tiles: { live: true, size: 1024, second: 1024 },
    instances: Infinity,
    governor: { down: 1 / 50, up: 0 },
  })
})

await test('no tier draws more of anything than the tier over it', () => {
  for (const [lower, upper] of [['phone', 'mid'], ['mid', 'full']] as const) {
    const [less, more] = [numbers(qualityOf(lower)), numbers(qualityOf(upper))]
    for (const name of ['pixelRatio', 'pipeline.nodes', 'scenery', 'bands.near', 'bands.middle', 'bands.nearCap', 'poses', 'squads', 'tiles.size', 'tiles.second', 'instances']) {
      assert.ok(less[name] <= more[name], `${name}: ${lower} ${less[name]}, ${upper} ${more[name]}`)
    }
  }
})

await test('the rule steps down one tier where the mean frame time is over the tier’s own, and not at it', () => {
  assert.equal(nextTier('full', 1 / 50), null)
  assert.equal(nextTier('full', 1 / 50 + 1e-6), 'mid')
  assert.equal(nextTier('full', 1 / 30), 'mid')
  assert.equal(nextTier('mid', 1 / 45), null)
  assert.equal(nextTier('mid', 1 / 45 + 1e-6), 'phone')
  assert.equal(nextTier('mid', 1), 'phone')
  // Nothing lies under the phone tier
  assert.equal(nextTier('phone', 1 / 20), null)
  assert.equal(nextTier('phone', 10), null)
  assert.equal(qualityOf('phone').governor.down, Infinity)
})

await test('the rule steps up one tier where the mean frame time is under the tier’s other time, and not at it', () => {
  assert.equal(nextTier('phone', 1 / 58), null)
  assert.equal(nextTier('phone', 1 / 58 - 1e-6), 'mid')
  assert.equal(nextTier('phone', 1 / 60), 'mid')
  assert.equal(nextTier('mid', 1 / 58), null)
  assert.equal(nextTier('mid', 1 / 60), 'full')
  assert.equal(nextTier('mid', 1 / 120), 'full')
  // Nothing lies over the full tier
  assert.equal(nextTier('full', 1 / 60), null)
  assert.equal(nextTier('full', 1 / 240), null)
  assert.equal(qualityOf('full').governor.up, 0)
})

await test('the rule stays between a tier’s two times, and where nothing was measured', () => {
  for (const tier of tiers) {
    const { down, up } = qualityOf(tier).governor
    assert.ok(up < down, tier)
    assert.equal(nextTier(tier, Math.max(up, 1 / 57)), null, tier)
    for (const none of [0, -1, NaN]) assert.equal(nextTier(tier, none), null, `${tier} at ${none}`)
  }
  assert.equal(nextTier('mid', 1 / 55), null)
  assert.equal(nextTier('full', 1 / 55), null)
})

await test('a mean that steps a tier up does not step the tier over it down again', () => {
  for (const [lower, upper] of [['phone', 'mid'], ['mid', 'full']] as const) {
    assert.ok(qualityOf(lower).governor.up < qualityOf(upper).governor.down, `${lower} to ${upper}`)
    // Over every mean from a 240th of a second to a quarter of one: one that steps up is never one the tier
    // stepped to steps down at
    for (let mean = 1 / 240; mean < 0.25; mean += 1 / 2400) {
      if (nextTier(lower, mean) === upper) assert.notEqual(nextTier(upper, mean), lower, `${lower} at ${mean}`)
    }
  }
})

await test('the rule only ever steps one tier at a time', () => {
  for (let mean = 1 / 240; mean < 2; mean *= 1.07) {
    assert.ok([null, 'mid'].includes(nextTier('full', mean)))
    assert.ok([null, 'phone', 'full'].includes(nextTier('mid', mean)))
    assert.ok([null, 'mid'].includes(nextTier('phone', mean)))
  }
})

await test('the first guess reads a device held in the hand as a phone, a tablet with many cores as the middle tier, and the rest by their cores and their backend', () => {
  const device = (over: Partial<Device>): Device => ({ cores: 8, memory: 8, pixels: 1170 * 2532, touch: false, webgpu: true, ...over })
  assert.equal(guessTier(device({ touch: true })), 'phone')
  assert.equal(guessTier(device({ touch: true, cores: 4, pixels: 2048 * 2732 })), 'phone')
  assert.equal(guessTier(device({ touch: true, pixels: 2048 * 2732 })), 'mid')
  assert.equal(guessTier(device({ touch: true, pixels: 2048 * 2732, memory: 4 })), 'phone')
  assert.equal(guessTier(device({})), 'full')
  assert.equal(guessTier(device({ cores: 12, memory: 0 })), 'full')
  assert.equal(guessTier(device({ webgpu: false })), 'mid')
  assert.equal(guessTier(device({ cores: 4 })), 'mid')
  assert.equal(guessTier(device({ memory: 4 })), 'mid')
  // A device that says nothing of itself is not taken for a large one
  assert.equal(guessTier({ cores: 0, memory: 0, pixels: 0, touch: false, webgpu: false }), 'mid')
  assert.equal(guessTier({ cores: 0, memory: 0, pixels: 0, touch: true, webgpu: false }), 'phone')
})
