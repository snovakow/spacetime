import assert from 'node:assert/strict'
import test from 'node:test'
import { stub } from './kind.ts'
import type { Level, Play, Specs } from './level.ts'
import { defineLevel, isBuilt, validateLevel } from './level.ts'
import type { Kinds } from './registry.ts'

// Tables of the test's own, since what the registry's kinds are changes as they are built: in every family a
// level names, one kind that is built and one that is not
const kinds: Kinds = {
  gates: { plus: { built: true, tuning: {}, apply: (count) => count + 1, label: () => '+1' }, hollow: stub },
  gateWays: { sliding: { built: true, tuning: {} }, hollow: stub },
  formations: { block: { built: true, tuning: {}, slot() {} }, hollow: stub },
  verbs: { strike: { built: true, tuning: {} }, hollow: stub },
  prey: { any: { built: true, tuning: {}, isPrey: () => true }, hollow: stub },
  behaviours: { stand: { built: true, tuning: {}, move() {} }, hollow: stub },
  setPieces: { drop: { built: true, tuning: {}, step() {} }, hollow: stub },
  elements: { patch: { built: true, tuning: {}, footprint: 'area', step() {} }, hollow: stub },
  traits: {},
  journeyRules: {},
}

const near = { kind: 'plus', s: 40, x: -2, width: 3, ways: { sliding: {} } }
const far = { kind: 'plus', s: 120, x: 2, width: 3 }
const stream = { s: [10, 30], x: 2, every: 5, value: 1 } as const
const blocker = { count: 10, s: 100, x: 0, width: 4, frees: { gates: [1], bodies: [0] } }
const boss = { s: 190, x: 0, health: 40, toll: 5, attacks: [{ kind: 'patch' }] }

// A play that names every family and has no fault, which each case changes in one place. It is a level over the
// test's tables, whose ids the registry's do not hold
const sound: Play<Specs> = {
  speed: 10,
  strip: { length: 200, width: 8, walls: [{ s: [50, 80], x: 0, open: { from: 4, to: 9 } }] },
  stars: [20, 50],
  formation: { kind: 'block' },
  verb: { kind: 'strike' },
  prey: { kind: 'any' },
  gates: [near, far],
  pickups: [stream],
  cast: { sentry: { kind: 'stand', strength: 2 } },
  bodies: [{ cast: 'sentry', s: 150, x: 0, width: 6, count: 12, held: true }],
  blockers: [blocker],
  hazards: [{ kind: 'patch', open: { from: 2, to: 6 } }],
  setPieces: [{ kind: 'drop', id: 'tree' }],
  bosses: [boss],
}

function levelWith(change: Partial<Play<Specs>>): Level<Specs> {
  return { id: 'trial', name: 'Trial', play: { ...sound, ...change } }
}

await test('a level with no fault validates', () => {
  assert.deepEqual(validateLevel(levelWith({}), kinds), [])
})

await test('a level with nothing to play validates, and is known as not built', () => {
  const later = defineLevel({ id: 'later', name: 'Later' })
  assert.deepEqual(validateLevel(later), [])
  assert.equal(isBuilt(later), false)
  assert.equal(isBuilt(levelWith({})), true)
})

const refused: readonly (readonly [name: string, change: Partial<Play<Specs>>, fault: RegExp])[] = [
  ['a gate off the strip, across it', { gates: [{ ...near, x: 3 }, far] }, /^Gate 0 stands off the strip/],
  ['a gate off the strip, along it', { gates: [near, { ...far, s: 240 }] }, /^Gate 1 stands off the strip/],
  ['a gate whose kind is a stub', { gates: [{ ...near, kind: 'hollow' }, far] }, /^Gate 0 names 'hollow', which is not built yet/],
  ['a gate offered in a way that is a stub', { gates: [near, { ...far, ways: { hollow: {} } }] }, /^Gate 1 names 'hollow', which is not built yet/],
  ['a formation that is a stub', { formation: { kind: 'hollow' } }, /^The formation names 'hollow', which is not built yet/],
  ['a verb that is a stub', { verb: { kind: 'hollow' } }, /^The verb names 'hollow', which is not built yet/],
  ['a prey rule that is a stub', { prey: { kind: 'hollow' } }, /^The prey rule names 'hollow', which is not built yet/],
  ['a behaviour that is a stub', { cast: { sentry: { kind: 'hollow', strength: 2 } } }, /^The cast's 'sentry' names 'hollow', which is not built yet/],
  ['an element that is a stub', { hazards: [{ kind: 'hollow' }] }, /^Hazard 0 names 'hollow', which is not built yet/],
  ['a set piece that is a stub', { setPieces: [{ kind: 'hollow', id: 'tree' }] }, /^Set piece 0 names 'hollow', which is not built yet/],
  ["a boss's attack that is a stub", { bosses: [{ ...boss, attacks: [{ kind: 'hollow' }] }] }, /^Boss 0's attack 0 names 'hollow', which is not built yet/],
  ['a kind no table holds', { verb: { kind: 'missing' } }, /^The verb names 'missing', which no table holds/],
  ['a turn outside the strip', { turn: { at: 240, to: 0 } }, /^The turn, at 240, is not on the strip/],
  ["a finish before the strip's start", { turn: { at: 180, to: -5 } }, /^The finish, at -5, is before the strip's start/],
  ['a finish not short of its turn', { turn: { at: 180, to: 180 } }, /^The finish, at 180, is not short of the turn at 180/],
  ['a gate past a turn', { turn: { at: 100, to: 0 } }, /^Gate 1 stands past the turn/],
  ['a stream of pickups past a turn', { turn: { at: 130, to: 0 }, pickups: [{ ...stream, s: [10, 140] }] }, /^Stream of pickups 0 runs past the turn/],
  ['a stand with a turn', { stand: true, turn: { at: 180, to: 0 } }, /^The level is a stand and has a turn/],
  ['a blocker that rides in a level that turns', { turn: { at: 180, to: 0 }, blockers: [{ count: 10, s: 12, x: 0, width: 4, rides: true }] }, /^Blocker 0 rides, in a level that turns/],
  ['a blocker that ties again and frees a gate', { blockers: [{ ...blocker, again: true, frees: { gates: [1], setPieces: [0] } }] }, /^Blocker 0 is tied again, and frees more than set pieces/],
  ['a blocker that ties again and frees nothing', { blockers: [{ count: 10, s: 100, x: 0, width: 4, again: true }] }, /^Blocker 0 is tied again, and frees no set piece/],
  ['a blocker that frees what the level does not hold', { blockers: [{ ...blocker, frees: { gates: [2] } }] }, /^Blocker 0 frees gate 2, which the level does not hold/],
  ['a turn that wakes bodies that are not held', { turn: { at: 180, to: 0, frees: { bodies: [0] } }, bodies: [{ cast: 'sentry', s: 150, x: 0, width: 6, count: 12 }], blockers: [] }, /^The turn frees group of bodies 0, which is not held/],
  ['bodies of no cast', { bodies: [{ cast: 'nobody', s: 150, x: 0, width: 6, count: 12, held: true }] }, /^Group of bodies 0 names 'nobody', which is not in the cast/],
  ['a wall off the strip', { strip: { length: 200, width: 8, walls: [{ s: [50, 280], x: 0 }] } }, /^Wall 0 runs off the strip/],
  ['a window that shuts before it opens', { hazards: [{ kind: 'patch', open: { from: 6, to: 2 } }] }, /^Hazard 0 has a window that shuts at 2/],
  ['stars that do not climb', { stars: [50, 20] }, /^The stars' counts, 50 and 20, do not climb/],
  ['set pieces that share an id', { setPieces: [{ kind: 'drop', id: 'tree' }, { kind: 'drop', id: 'tree' }] }, /^Set piece 1 shares its id, 'tree'/],
  ['no speed', { speed: 0 }, /^The level's speed, 0, is not above 0/],
]

for (const [name, change, fault] of refused) {
  await test(`validation refuses ${name}`, () => {
    const faults = validateLevel(levelWith(change), kinds)
    assert.equal(faults.length, 1, faults.join(' '))
    assert.match(faults[0], fault)
  })
}

await test('a stand may hold a blocker that rides, ties again and frees a set piece', () => {
  const riding = { count: 10, s: 12, x: 0, width: 4, rides: true, again: true, frees: { setPieces: [0] } } as const
  assert.deepEqual(validateLevel(levelWith({ stand: true, blockers: [riding] }), kinds), [])
})

await test("validation asks a kind for its own data's faults", () => {
  const strict: Kinds = {
    ...kinds,
    gates: { plus: { built: true, tuning: {}, apply: (count) => count, label: () => '', validate: () => ['A gate of this kind is never right.'] } },
    setPieces: { drop: { built: true, tuning: {}, step() {}, validate: (_spec, piece) => [`Set piece ${piece} is never right.`] } },
  }
  assert.deepEqual(validateLevel(levelWith({}), strict), [
    'A gate of this kind is never right.',
    'A gate of this kind is never right.',
    'Set piece 0 is never right.',
  ])
})

await test('a level that names a kind no table holds fails typecheck, and validation against the registry', () => {
  const plain: Play = { speed: 10, strip: { length: 100, width: 8, walls: [] }, stars: [20, 50], gates: [] }
  // @ts-expect-error: the registry holds no formation of this name
  const level = defineLevel({ id: 'trial', name: 'Trial', play: { ...plain, formation: { kind: 'nothing' } } })
  assert.deepEqual(validateLevel(level), ["The formation names 'nothing', which no table holds."])
  assert.deepEqual(validateLevel(defineLevel({ id: 'trial', name: 'Trial', play: plain })), [])
})
