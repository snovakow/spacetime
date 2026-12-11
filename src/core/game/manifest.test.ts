import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtureLevel, levelWith } from '../rules/fixture.ts'
import { stub } from '../rules/kind.ts'
import type { BuiltLevel, Level } from '../rules/level.ts'
import type { Kinds } from '../rules/registry.ts'
import { kinds } from '../rules/registry.ts'
import { createRun } from '../rules/run.ts'
import { defineJourney } from './journey.ts'
import type { Idea, Manifest } from './manifest.ts'
import { defineGame, shown, startOf, validateGame, voicing } from './manifest.ts'
import type { Progress } from './progress.ts'
import { emptyProgress } from './progress.ts'

// A game made here: a journey of three levels, the middle one with nothing to play yet, and a second journey of
// one. Its levels are the rules' own under other ids
const first: BuiltLevel = { ...fixtureLevel, id: 'first', name: 'First' }
const locked: Level = { id: 'locked', name: 'Locked' }
const third: BuiltLevel = { ...fixtureLevel, id: 'third', name: 'Third' }
const alone: BuiltLevel = { ...fixtureLevel, id: 'alone', name: 'Alone' }

const out = defineJourney({ id: 'out', name: 'Out', rules: ['pace'], levels: [first, locked, third] })
const back = defineJourney({ id: 'back', name: 'Back', rules: [], levels: [alone] })
const game = defineGame({ id: 'made-here-1', title: 'Made here', journeys: [out, back], tuning: { capacity: { pickups: 40 } }, words: { add: 'More' } })

// The registry's tables with the one rule the game names not built, whatever the registry has built of it
const unbuilt: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: stub } }

// And with that rule made here: it carries a pace, and sets it as a level begins
const paced: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => 1, parse: (saved) => (typeof saved === 'number' ? saved : 1), begin: (world, carried) => void (world.pace = typeof carried === 'number' ? carried : 1) } } }

// Axes made here, said as plain numbers
const axes = { size: { name: 'Size', format: String }, clock: { name: 'Clock', format: String }, date: { name: 'Date', format: String } }

await test('a game and a journey are what their files hand over', () => {
  assert.equal(defineGame(game), game)
  assert.equal(defineJourney(out), out)
  assert.deepEqual(Object.keys(game), ['id', 'title', 'journeys', 'tuning', 'words'])
  assert.deepEqual(Object.keys(out), ['id', 'name', 'rules', 'levels'])
})

await test('a game validates with a rule that is not built yet and a level with nothing to play yet', () => {
  assert.deepEqual(validateGame(game, undefined, unbuilt), [])
  assert.deepEqual(validateGame(game, undefined, paced), [])
  // No look is named, so any loaders will do, and none
  assert.deepEqual(validateGame(game, [], unbuilt), [])
})

await test("every fault of a game's first form is said in words", () => {
  const faultsOf = (manifest: Manifest, lookIds?: readonly string[]): readonly string[] => validateGame(manifest, lookIds, unbuilt)

  assert.deepEqual(faultsOf({ id: 'Made Here', title: '', journeys: [] }), [
    "The game's id, 'Made Here', is not small letters, digits and hyphens alone.",
    'The game has no title.',
    'The game has no journey.',
  ])
  assert.deepEqual(faultsOf({ ...game, id: '' }), ["The game's id, '', is not small letters, digits and hyphens alone."])

  assert.deepEqual(faultsOf({ ...game, journeys: [{ ...out, id: '', name: '' }, { ...back, levels: [] }] }), [
    'Journey 0 has no id.',
    'Journey 0 has no name.',
    "The journey 'back' has no level.",
  ])
  assert.deepEqual(faultsOf({ ...game, journeys: [out, { ...back, id: 'out' }] }), ["The journey 'out' shares its id with another."])
  assert.deepEqual(faultsOf({ ...game, journeys: [{ ...out, rules: ['pace', 'pace'] }] }), ["The journey 'out' names the rule 'pace' twice."])

  // A level's id is one of a kind across the game's journeys, and a level's own faults are told with its id
  assert.deepEqual(faultsOf({ ...game, journeys: [out, { ...back, levels: [first] }] }), ["The level 'first' is in the game twice."])
  const slow = { ...levelWith({ speed: 0 }), id: 'slow' }
  assert.deepEqual(faultsOf({ ...game, journeys: [{ ...back, levels: [slow] }] }), ["The level 'slow': The level's speed, 0, is not above 0."])
  assert.deepEqual(faultsOf({ ...game, journeys: [{ ...back, levels: [{ id: '', name: '' }] }] }), ["The level '': The level has no id.", "The level '': The level has no name."])

  // A look is held to the game's loaders only where their keys are handed
  const dressed = { ...game, journeys: [{ ...back, levels: [{ ...alone, look: 'alone' }] }] }
  assert.deepEqual(faultsOf(dressed), [])
  assert.deepEqual(faultsOf(dressed, ['alone', 'other']), [])
  assert.deepEqual(faultsOf(dressed, ['other']), ["The level 'alone' names the look 'alone', which the game's loaders do not hold."])
})

await test('a rule that no table holds is a fault, and a level naming a kind not built yet is one', () => {
  const { fuse: _fuse, ...others } = kinds.journeyRules
  const fewer: Kinds = { ...kinds, journeyRules: { ...others, pace: stub } }
  assert.deepEqual(validateGame({ ...game, journeys: [{ ...back, rules: ['fuse'] }] }, undefined, fewer), ["The journey 'back' names the rule 'fuse', which no table holds."])

  const hollow: Kinds = { ...unbuilt, gates: { ...kinds.gates, add: stub } }
  const faults = validateGame({ ...game, journeys: [back] }, undefined, hollow)
  assert.ok(faults.length > 0)
  for (const fault of faults) assert.match(fault, /^The level 'alone': Gate \d+ names 'add', which is not built yet\.$/)
})

await test("a level is started under its journey's rules, with the game's numbers and words", () => {
  for (const level of [first, third]) {
    const start = startOf(game, level, emptyProgress)
    assert.equal(start.rules, out.rules)
    assert.equal(start.tuning, game.tuning)
    assert.equal(start.words, game.words)
    assert.equal(start.carried, undefined)
  }
  assert.deepEqual(startOf(game, alone, emptyProgress).rules, [])

  // A level the game does not hold is played under no rules, with the game's numbers and words all the same
  const stray = startOf(game, fixtureLevel, emptyProgress)
  assert.deepEqual(stray, { rules: [], carried: undefined, tuning: game.tuning, words: game.words })

  // The game's numbers reach the run that is made from them
  const run = createRun(third, { ...startOf(game, third, emptyProgress), seed: 1, kinds: unbuilt })
  assert.equal(run.world.pickups.capacity, 40)
})

await test('a level is handed what the built level before it in its journey left, and no other', () => {
  const progress: Progress = { levels: {}, carried: { out: { first: { pace: 1.5 }, third: { pace: 0.5 } }, back: { alone: { pace: 3 } } }, endings: [] }

  // The level before the third has nothing to play, so the third is handed what the first left
  assert.deepEqual(startOf(game, third, progress).carried, { pace: 1.5 })
  // An earlier level starts without what a later one left, and nothing crosses from one journey to another
  assert.equal(startOf(game, first, progress).carried, undefined)
  assert.equal(startOf(game, alone, progress).carried, undefined)

  // A replay of the first replaces what it left
  const replayed: Progress = { ...progress, carried: { ...progress.carried, out: { ...progress.carried.out, first: { pace: 0.75 } } } }
  assert.deepEqual(startOf(game, third, replayed).carried, { pace: 0.75 })

  // Where the level before it left nothing, a run's rules start as a new journey does
  const unplayed: Progress = { ...progress, carried: { back: progress.carried.back } }
  assert.equal(startOf(game, third, unplayed).carried, undefined)

  // And the run made from it plays under the rule, with what was carried
  const paceOf = (level: BuiltLevel, saved: Progress): number => createRun(level, { ...startOf(game, level, saved), seed: 1, kinds: paced }).pace
  assert.equal(paceOf(third, progress), 1.5)
  assert.equal(paceOf(third, replayed), 0.75)
  assert.equal(paceOf(third, unplayed), 1)
  assert.equal(paceOf(first, progress), 1)
})

await test('every level is voiced at 1 and 1 until a game says how its place is heard, and then by its place', () => {
  for (const level of [first, locked, third, alone]) assert.deepEqual(voicing(game, level), { pitch: 1, tempo: 1 })
  assert.notEqual(voicing(game, first), voicing(game, first))

  // A twelfth of an octave down for each power of ten of size, and a twenty-fourth down for each of the clock
  const heard = defineGame({ ...game, axes, sound: { pitch: { axis: 'size', perPower: -1 / 12 }, tempo: { axis: 'clock', perPower: -1 / 24 } } })
  const at = (place: Readonly<Record<string, number>>): Level => ({ id: 'placed', name: 'Placed', place })
  const close = (got: { pitch: number; tempo: number }, pitch: number, tempo: number): void => {
    assert.ok(Math.abs(got.pitch - pitch) < 1e-12 && Math.abs(got.tempo - tempo) < 1e-12, JSON.stringify(got))
  }
  close(voicing(heard, at({ size: 1, clock: 1 })), 1, 1)
  close(voicing(heard, at({ size: 1e-12, clock: 1e12 })), 2, 2 ** -0.5)
  close(voicing(heard, at({ size: 1e12, clock: 1e-12 })), 0.5, 2 ** 0.5)
  // An axis the place does not stand on, and a value no power of ten reaches, are heard at 1
  close(voicing(heard, at({ clock: 1e-24 })), 1, 2)
  close(voicing(heard, at({ size: -5, clock: 0 })), 1, 1)
  close(voicing(heard, { id: 'nowhere', name: 'Nowhere' }), 1, 1)
})

await test("every fault of a game's axes, ideas, maps, journeys and sound is said in words", () => {
  const faultsOf = (manifest: Manifest, lookIds?: readonly string[]): readonly string[] => validateGame(manifest, lookIds, unbuilt)
  const ending = { name: 'The end', opensAfter: 'third', skip: 'always', steps: [{ ticks: 60, beats: [{ kind: 'one' }] }] } as const
  const whole = defineJourney({
    ...out,
    levels: [{ ...first, place: { clock: 1 } }, locked, third],
    along: 'clock',
    span: { from: 1e-3, to: 1e6, home: 1 },
    levelSpan: 50,
    rungs: [{ id: 'near', name: 'Near', from: 1e-3, to: 1e3 }],
    marks: [{ id: 'beat', name: 'Beat', at: 1, source: 'A second' }],
    stretches: [{ name: 'Body', from: 0.01, to: 1e3, fromSource: 'Made here' }],
    passage: { along: 'clock', steps: [{ beats: [{ kind: 'regear' }] }] },
    dials: { clock: 'clock', marks: ['beat'] },
    ending,
  })
  const ideal = defineGame({ ...game, axes, journeys: [whole, back], ideas: [{ id: 'scale', name: 'Scale', journeys: ['out'], map: { kind: 'ladders' } }], sound: { pitch: { axis: 'size', perPower: -1 / 12 } } })
  assert.deepEqual(faultsOf(ideal), [])
  assert.deepEqual(faultsOf(ideal, []), [])

  assert.deepEqual(faultsOf({ ...ideal, axes: { ...axes, 'Bad Id': { name: '', format: String } } }), ["The axis 'Bad Id' has an id that is not small letters, digits and hyphens alone.", "The axis 'Bad Id' has no name."])
  assert.deepEqual(faultsOf({ ...ideal, journeys: [{ ...whole, levels: [{ ...first, place: { depth: 2 } }, third] }, back] }), ["The level 'first' is placed on the axis 'depth', which the game does not name."])
  assert.deepEqual(faultsOf({ ...ideal, sound: { pitch: { axis: 'depth', perPower: Number.NaN } } }), ["The game's pitch follows the axis 'depth', which the game does not name.", "The game's pitch moves by NaN a power of ten, which is no number."])

  // The ideas: one or two of the game's journeys, under a map of a kind the registry holds, by that kind's checks
  assert.deepEqual(
    faultsOf({
      ...ideal,
      ideas: [
        { id: '', name: '', journeys: ['out'] },
        { id: 'twice', name: 'Twice', journeys: ['out', 'out'] },
        { id: 'twice', name: 'Again', journeys: ['nowhere'] },
      ],
    }),
    ['Idea 0 has no id.', 'Idea 0 has no name.', "The idea 'twice' shows the journey 'out' twice.", "The idea 'twice' shares its id with another.", "The idea 'twice' shows the journey 'nowhere', which the game does not hold."],
  )
  // @ts-expect-error: the registry holds no map of this kind
  const globe: Idea = { id: 'odd', name: 'Odd', journeys: ['out'], map: { kind: 'globe' } }
  assert.deepEqual(faultsOf({ ...ideal, ideas: [globe] }), ["The idea 'odd' has a map of the kind 'globe', which no table holds."])
  assert.deepEqual(faultsOf({ ...ideal, ideas: [{ id: 'scale', name: 'Scale', journeys: ['out', 'back'], map: { kind: 'ladders', ties: [{ name: 'light', from: 'out', to: 'out', rate: 0 }] } }] }), [
    "The ladders of the idea 'scale' show the journey 'back', which stands on no axis.",
    "The ladders of the idea 'scale' show the journey 'back', which has no span.",
    "The ladders of the idea 'scale' have the tie 'light', which ties a ladder to itself.",
    "The ladders of the idea 'scale' have the tie 'light', which has a rate of 0, which is not above 0.",
  ])
  assert.deepEqual(faultsOf({ ...ideal, ideas: [{ id: 'when', name: 'When', journeys: ['out'], map: { kind: 'timeline', perScreen: 1e9, lens: { from: -1e7, to: 100, screens: 1 }, beyond: 'powers' } }] }), [
    "The timeline of the idea 'when' shows the journey 'out', which begins at 0.001 years from today, which is not in the past.",
  ])

  // A journey's axis, span, rungs, marks, stretches, dials, passage and ending
  const faulty = defineJourney({
    ...whole,
    along: 'depth',
    span: { from: 10, to: 1, home: 1 },
    levelSpan: 0,
    rungs: [
      { id: 'near', name: 'Near', from: 3, to: 2 },
      { id: 'near', name: 'Again', horizon: true },
    ],
    marks: [
      { id: 'beat', name: 'Beat', at: Number.POSITIVE_INFINITY, source: '' },
      { id: 'beat', name: 'Again', at: 1 },
    ],
    stretches: [{ name: 'Body', from: 2, to: 2 }],
    dials: { clock: 'depth', marks: ['beat', 'pulse'] },
    // @ts-expect-error: the registry holds no beat of this kind
    passage: { along: 'depth', steps: [{ ticks: 0.5, ticksAPower: 0, beats: [{ kind: 'spin' }] }, { beats: [] }] },
    ending: { ...ending, opensAfter: 'nowhere', rung: 'far', look: 'end', steps: [] },
  })
  assert.deepEqual(faultsOf({ ...ideal, ideas: [], journeys: [faulty, back] }, ['first']), [
    "The journey 'out' stands on the axis 'depth', which the game does not name.",
    "The journey 'out' spans 10 to 1, which runs backwards.",
    "The journey 'out' stands a level at 0 times its place, which is not above 0.",
    "The journey 'out' has the rung 'near' from 3 to 2, which runs backwards.",
    "The journey 'out' has two rungs named 'near'.",
    "The journey 'out' has the mark 'beat' at Infinity, which is no place.",
    "The journey 'out' has the mark 'beat' with an empty source.",
    "The journey 'out' has two marks named 'beat'.",
    "The journey 'out' has the stretch 'Body' from 2 to 2, which runs backwards.",
    "The journey 'out' reads its dials from the axis 'depth', which the game does not name.",
    "The journey 'out' has a dial for the mark 'pulse', which it does not have.",
    "The journey 'out' plays its passage along the axis 'depth', which the game does not name.",
    "The journey 'out''s passage, step 0, names the beat 'spin', which no table holds.",
    "The journey 'out''s passage, step 0, lasts 0.5 ticks, which is not a whole number above 0.",
    "The journey 'out''s passage, step 0, takes 0 ticks a power, which is not above 0.",
    "The journey 'out''s passage, step 1, has no beat.",
    "The journey 'out''s ending opens after the level 'nowhere', which the journey does not hold.",
    "The journey 'out''s ending stands on the rung 'far', which the journey does not have.",
    "The journey 'out''s ending names the look 'end', which the game's loaders do not hold.",
    "The journey 'out''s ending has no step.",
  ])
})

await test("what a journey's rules show is gathered for its map, and for a level's card", () => {
  // A rule made here: it carries names, and shows each in the game's word for it, or as it is
  const names = (saved: unknown): readonly string[] => (Array.isArray(saved) ? saved.filter((one): one is string => typeof one === 'string') : [])
  const showing: Kinds = {
    ...kinds,
    journeyRules: {
      ...kinds.journeyRules,
      pace: { built: true, tuning: {}, fresh: () => [], parse: names, shows: (carried, naming) => names(carried).map((id) => ({ id, name: naming.name(id, id), line: `Kept: ${id}` })) },
    },
  }
  const progress: Progress = { levels: {}, carried: { out: { first: { pace: ['add', 'keen'] } }, back: { alone: { pace: ['spined'] } } }, endings: [] }

  // Beside the map, what the journey carries on, the game's own word standing where it has one
  assert.deepEqual(shown(game, 'out', progress, showing), [
    { id: 'add', name: 'More', line: 'Kept: add' },
    { id: 'keen', name: 'keen', line: 'Kept: keen' },
  ])
  // From the furthest level to have left anything: a later level's replaces an earlier one's
  const further: Progress = { ...progress, carried: { ...progress.carried, out: { ...progress.carried.out, third: { pace: ['swift'] } } } }
  assert.deepEqual(shown(game, 'out', further, showing), [{ id: 'swift', name: 'swift', line: 'Kept: swift' }])
  // A journey that has left nothing shows what a new one carries, which is nothing here
  assert.deepEqual(shown(game, 'out', emptyProgress, showing), [])

  // For a card, what that level starts with: what the built level before it left, and nothing for the first
  assert.deepEqual(shown(game, 'out', further, showing, 'third').map((one) => one.id), ['add', 'keen'])
  assert.deepEqual(shown(game, 'out', further, showing, 'first'), [])
  assert.deepEqual(shown(game, 'out', further, showing, 'locked').map((one) => one.id), ['add', 'keen'])

  // What was saved is made whole by the rule before it is shown
  const broken: Progress = { ...progress, carried: { out: { first: { pace: ['add', 7, null] } } } }
  assert.deepEqual(shown(game, 'out', broken, showing).map((one) => one.id), ['add'])

  // A journey under no rules, a rule not built yet, a rule that shows nothing, and a journey or a level the game
  // does not hold each show nothing
  assert.deepEqual(shown(game, 'back', progress, showing), [])
  assert.deepEqual(shown(game, 'out', progress, unbuilt), [])
  assert.deepEqual(shown(game, 'out', progress, paced), [])
  assert.deepEqual(shown(game, 'nowhere', progress, showing), [])
  assert.deepEqual(shown(game, 'out', progress, showing, 'alone'), [])
})
