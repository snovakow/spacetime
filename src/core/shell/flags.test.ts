import assert from 'node:assert/strict'
import test from 'node:test'
import { pageFlags, parseFlags } from './flags.ts'
import type { Flags } from './flags.ts'

const none: Flags = {
  level: null,
  pilot: false,
  seed: null,
  at: null,
  mass: null,
  sight: null,
  webgl: false,
  debug: false,
  fixture: false,
  motion: null,
  bands: true,
  horde: null,
  tier: null,
  variant: null,
  without: null,
  load: null,
  lose: null,
  cycle: null,
  measure: false,
  passage: null,
  ending: null,
}

await test('an address with no query sets no flag, with or without its question mark', () => {
  assert.deepEqual(parseFlags(''), none)
  assert.deepEqual(parseFlags('?'), none)
  assert.equal(Object.keys(none).length, 21)
})

await test('every one of the twenty-one flags is read', () => {
  const address =
    '?level=meadow&pilot&seed=7&at=12.5&mass=200&sight=30&webgl&debug&fixture&motion=reduce&bands=off&horde=900&tier=phone&variant=dusk&without=skins.units&load=4&lose=3&cycle=20&measure&passage=meadow&ending=space'
  assert.deepEqual(parseFlags(address), {
    level: 'meadow',
    pilot: true,
    seed: 7,
    at: 12.5,
    mass: 200,
    sight: 30,
    webgl: true,
    debug: true,
    fixture: true,
    motion: 'reduce',
    bands: false,
    horde: 900,
    tier: 'phone',
    variant: 'dusk',
    without: 'skins.units',
    load: 4,
    lose: 3,
    cycle: 20,
    measure: true,
    passage: 'meadow',
    ending: 'space',
  })
  // Without the question mark too
  assert.equal(parseFlags('level=meadow').level, 'meadow')
})

await test('the pilot steers, seeks the worst, or is turned off', () => {
  assert.equal(parseFlags('?pilot').pilot, true)
  assert.equal(parseFlags('?pilot=').pilot, true)
  assert.equal(parseFlags('?pilot=1').pilot, true)
  assert.equal(parseFlags('?pilot=worst').pilot, 'worst')
  assert.equal(parseFlags('?pilot=off').pilot, false)
  assert.equal(parseFlags('?pilot=false').pilot, false)
})

await test('a switch is on where it is named, whatever it holds, but for the words that turn it off', () => {
  for (const name of ['webgl', 'debug', 'fixture', 'measure'] as const) {
    assert.equal(parseFlags(`?${name}`)[name], true, name)
    assert.equal(parseFlags(`?${name}=1`)[name], true, name)
    assert.equal(parseFlags(`?${name}=true`)[name], true, name)
    assert.equal(parseFlags(`?${name}=0`)[name], false, name)
    assert.equal(parseFlags(`?${name}=off`)[name], false, name)
    assert.equal(parseFlags(`?${name}=NO`)[name], false, name)
  }
  assert.equal(parseFlags('?bands=off').bands, false)
  assert.equal(parseFlags('?bands=OFF').bands, false)
  assert.equal(parseFlags('?bands=0').bands, false)
  assert.equal(parseFlags('?bands=false').bands, false)
  assert.equal(parseFlags('?bands=on').bands, true)
  assert.equal(parseFlags('?bands').bands, true)
})

await test('a value that cannot be what its flag asks for is taken as not given', () => {
  assert.deepEqual(
    parseFlags('?level=&seed=1.5&at=-1&mass=0&sight=-2&horde=10.5&tier=ultra&variant=%20&load=x&lose=-1&cycle=2.5&motion=slow&passage='),
    none,
  )
  assert.equal(parseFlags('?seed=abc').seed, null)
  assert.equal(parseFlags('?seed=-3').seed, -3)
  assert.equal(parseFlags('?at=0').at, 0)
  assert.equal(parseFlags('?at=Infinity').at, null)
  assert.equal(parseFlags('?sight=0').sight, 0)
  assert.equal(parseFlags('?mass=1').mass, 1)
  assert.equal(parseFlags('?mass=0.5').mass, null)
  assert.equal(parseFlags('?horde=0').horde, 0)
  assert.equal(parseFlags('?motion=full').motion, 'full')
  for (const tier of ['phone', 'mid', 'full'] as const) assert.equal(parseFlags(`?tier=${tier}`).tier, tier)
})

await test('values are read as the address spells them, spaces at either end aside', () => {
  assert.equal(parseFlags('?level=%20meadow%20').level, 'meadow')
  assert.equal(parseFlags('?without=skins.bodies.soldier').without, 'skins.bodies.soldier')
  assert.equal(parseFlags('?seed=%207').seed, 7)
})

await test('an ending named with nothing is the first journey that has one', () => {
  assert.equal(parseFlags('?ending').ending, '')
  assert.equal(parseFlags('?ending=').ending, '')
  assert.equal(parseFlags('?ending=space').ending, 'space')
  assert.equal(parseFlags('?level=meadow').ending, null)
})

await test('with no page, as here, the page has no flag set, and they are read once', () => {
  assert.deepEqual(pageFlags(), none)
  assert.equal(pageFlags(), pageFlags())
})
