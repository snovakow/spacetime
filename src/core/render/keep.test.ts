import assert from 'node:assert/strict'
import test from 'node:test'
import { keeps, madeFor } from './keep.ts'
import { qualityOf } from './quality.ts'
import type { Tier } from './quality.ts'

// The table of what is kept and what is made again, with nothing drawn. Two looks stand in for a look's module,
// each with two variants, since the rule reads them only as the objects they are; the options are the stage's
// whole, those no tile reads among them; and a run is its tick

const look = { id: 'one', variants: [{ id: 'first' }, { id: 'second' }] }
const other = { id: 'two', variants: [{ id: 'first' }] }
const [first, second] = look.variants
const options = { tier: 'full' as Tier, bands: true, reduceMotion: false, debug: false, measure: false, without: null as string | null }
// The options with some changed
const changed = (changes: Partial<typeof options> = {}): typeof options => ({ ...options, ...changes })

// A set made for the look's first variant, with these options, at a tier
const made = (tier: Tier) => madeFor(look, first, options, qualityOf(tier))
const tiers: readonly Tier[] = ['phone', 'mid', 'full']
const atStart = { tick: 0 }
const inPlay = [{ tick: 1 }, { tick: 600 }]

await test('kept: a new run in the same look, variant, motion setting, without and measure, at the tier the set was made at', () => {
  for (const tier of tiers) {
    const now = madeFor(look, first, changed(), qualityOf(tier))
    assert.equal(keeps(made(tier), now, atStart), true, tier)
  }
})

await test('kept: a change of the tier alone, with the run past its first tick', () => {
  for (const from of tiers) {
    for (const to of tiers) {
      for (const run of inPlay) assert.equal(keeps(made(from), madeFor(look, first, changed({ tier: to }), qualityOf(to)), run), true, `${from} to ${to} at tick ${run.tick}`)
    }
  }
})

await test("kept: a change of a setting that no tile's making reads", () => {
  for (const changes of [{ bands: false }, { debug: true }, { bands: false, debug: true }]) {
    for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(made('full'), madeFor(look, first, changed(changes), qualityOf('full')), run), true, `${JSON.stringify(changes)} at ${run ? `tick ${run.tick}` : 'no run'}`)
  }
})

await test('made again: a change of the look', () => {
  // Another look's variant is another object too, so the look is also changed where neither has a variant, and
  // where the plain look, which is none, is taken
  const bare = { id: 'three' }
  const alsoBare = { id: 'four' }
  for (const run of [atStart, inPlay[1], null]) {
    assert.equal(keeps(made('full'), madeFor(other, other.variants[0], options, qualityOf('full')), run), false)
    assert.equal(keeps(madeFor(bare, null, options, qualityOf('full')), madeFor(alsoBare, null, options, qualityOf('full')), run), false)
    assert.equal(keeps(madeFor(bare, null, options, qualityOf('full')), madeFor(null, null, options, qualityOf('full')), run), false)
  }
})

await test('made again: a change of the variant', () => {
  for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(made('full'), madeFor(look, second, options, qualityOf('full')), run), false)
})

await test('made again: a change of the motion setting', () => {
  for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(made('full'), madeFor(look, first, changed({ reduceMotion: true }), qualityOf('full')), run), false)
})

await test('made again: a change of without', () => {
  for (const without of ['tiles.sky', 'backdrop']) {
    for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(made('full'), madeFor(look, first, changed({ without }), qualityOf('full')), run), false, without)
  }
  const sky = madeFor(look, first, changed({ without: 'tiles.sky' }), qualityOf('full'))
  assert.equal(keeps(sky, madeFor(look, first, changed({ without: 'tiles.floor' }), qualityOf('full')), inPlay[1]), false)
})

await test('made again: a change of measure', () => {
  for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(made('full'), madeFor(look, first, changed({ measure: true }), qualityOf('full')), run), false)
})

await test("made again: a run at its first tick, at a tier whose tiles are not those the set was made at", () => {
  for (const from of tiers) {
    for (const to of tiers) if (to !== from) assert.equal(keeps(made(from), madeFor(look, first, changed({ tier: to }), qualityOf(to)), atStart), false, `${from} to ${to}`)
  }
})

await test("made again: no run, at a tier whose tiles are not those the set was made at", () => {
  for (const from of tiers) {
    for (const to of tiers) if (to !== from) assert.equal(keeps(made(from), madeFor(look, first, changed({ tier: to }), qualityOf(to)), null), false, `${from} to ${to}`)
  }
})

await test('made: where no set is laid yet', () => {
  for (const run of [atStart, inPlay[1], null]) assert.equal(keeps(null, made('full'), run), false)
})
