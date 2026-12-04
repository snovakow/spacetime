import assert from 'node:assert/strict'
import test from 'node:test'
import { checkLevel } from './check.ts'
import { fixtureLevel, levelWith } from './fixture.ts'
import { stub } from './kind.ts'
import type { Level, Specs } from './level.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import { playThrough } from './run.ts'

const one = { seeds: [1] }
const said = (failures: readonly string[], words: RegExp): boolean => failures.some((failure) => words.test(failure))

await test("the core's own level passes every shared check, on five seeds", (t) => {
  assert.deepEqual(checkLevel(fixtureLevel), [])
  for (const seed of [1, 2, 3, 4, 5]) {
    const best = playThrough(fixtureLevel, { seed, pilot: true })
    const unsteered = playThrough(fixtureLevel, { seed, pilot: false })
    const worst = playThrough(fixtureLevel, { seed, pilot: 'worst' })
    const line = (name: string, result: typeof best): string => `${name} ${result.finished ? 'finishes' : `is lost ${Math.round(result.progress * 100)}% along`}, count ${result.count}, ${result.stars} stars, ${result.ticks} ticks`
    t.diagnostic(`fixture, seed ${seed}: ${line('the pilot', best)}; ${line('no steering', unsteered)}; ${line('worst-seeking', worst)}`)
  }
})

await test('a level that does not validate fails with its faults, and is not played', () => {
  const failures = checkLevel(levelWith({ speed: 0, stars: [50, 20] }))
  assert.deepEqual(failures, ["The level's speed, 0, is not above 0.", "The stars' counts, 50 and 20, do not climb from 1 or more."])
})

await test('a level that names a kind not built yet fails, by tables made in the test', () => {
  // The registry's tables with one of the fixture's kinds of gate made a stub
  const tables: Kinds = { ...kinds, gates: { ...kinds.gates, subtract: stub } }
  assert.deepEqual(checkLevel(fixtureLevel, { kinds: tables }), ["Gate 3 names 'subtract', which is not built yet.", "Gate 4 names 'subtract', which is not built yet."])
  // And a formation no table holds
  const named: Level<Specs> = levelWith({ formation: { kind: 'wedge' } })
  assert.deepEqual(checkLevel(named), ["The formation names 'wedge', which no table holds."])
})

await test('a level with nothing to play has nothing to check, which is a failure', () => {
  assert.deepEqual(checkLevel({ id: 'later', name: 'Later' }), ['The level has nothing to play.'])
})

await test('a level the pilot loses fails', () => {
  // A gate the whole width of the strip takes the one unit there is
  const failures = checkLevel(levelWith({ pickups: [], gates: [{ kind: 'subtract', by: 3, s: 100, x: 0, width: 8 }] }), one)
  assert.ok(said(failures, /^Seed 1: the pilot's run was lost 20% of the way along its course, after 10\.0 seconds\.$/), failures.join(' '))
  assert.ok(said(failures, /^Seed 1: a run with no steering ended on 0, no lower than the pilot's 0\.$/))
})

await test('a level shorter or longer than a level may last fails', () => {
  const brief = levelWith({ strip: { length: 300, width: 8, walls: [] }, gates: fixtureLevel.play.gates.slice(0, 7), pickups: fixtureLevel.play.pickups?.slice(0, 1) })
  assert.deepEqual(checkLevel(brief, one), ["Seed 1: the pilot's run took 30.0 seconds, outside the 45 to 75 a level may last."])
  const long = levelWith({ strip: { length: 800, width: 8, walls: [] } })
  assert.deepEqual(checkLevel(long, one), ["Seed 1: the pilot's run took 80.0 seconds, outside the 45 to 75 a level may last."])
  // A level of just the shortest, and one a second short of the longest, pass
  assert.deepEqual(checkLevel(levelWith({ strip: { length: 450, width: 8, walls: [] } }), one), [])
  assert.deepEqual(checkLevel(levelWith({ strip: { length: 740, width: 8, walls: [] } }), one), [])
})

await test('a level that needs no steering fails: a run with none must end under three stars, and under the pilot', () => {
  // The fixture's run with no steering ends on nine
  assert.deepEqual(checkLevel(levelWith({ stars: [5, 9] }), one), ['Seed 1: a run with no steering took three stars.'])
  assert.deepEqual(checkLevel(levelWith({ stars: [5, 10] }), one), [])
  // With nothing on the strip, the pilot ends as a run with no steering does
  const bare = checkLevel(levelWith({ gates: [], pickups: [] }), one)
  assert.ok(said(bare, /^Seed 1: a run with no steering ended on 1, no lower than the pilot's 1\.$/), bare.join(' '))
})

await test('a level with no choice in its first three seconds fails', () => {
  // The fixture with its first pair of gates four seconds along
  const late = levelWith({ gates: fixtureLevel.play.gates.map((gate) => (gate.s === 20 ? { ...gate, s: 40 } : gate)), pickups: fixtureLevel.play.pickups?.slice(1) })
  assert.deepEqual(checkLevel(late, one), ["Seed 1: the pilot's run and the worst-seeking run hold the same count for the first 3 seconds, so nothing is chosen in them."])
  // At three seconds it passes, since the choice is made as the three seconds end
  const just = levelWith({ gates: fixtureLevel.play.gates.map((gate) => (gate.s === 20 ? { ...gate, s: 29.5 } : gate)) })
  assert.deepEqual(checkLevel(just, one), [])
})

await test('a level that cannot be lost, or played badly, fails: a pilot seeking the worst must be lost, or take one star at the most', () => {
  // Every gate gives, so the worst that can be done is to take none, and the second star stands at one
  const kind = levelWith({ stars: [1, 500], pickups: [], gates: [{ kind: 'add', by: 5, s: 20, x: -2, width: 3.6 }, { kind: 'multiply', by: 2, s: 200, x: 2, width: 3.6 }] })
  assert.deepEqual(checkLevel(kind, one), ['Seed 1: the worst-seeking run finished with 2 stars, on 1.'])
  // With the second star out of its reach it passes, though it cannot be lost
  assert.deepEqual(checkLevel(levelWith({ ...kind.play, stars: [5, 500] }), one), [])
})

await test('the checks are made on five seeds unless seeds are given, and with the rules, numbers and tables handed', () => {
  const bare = levelWith({ gates: [], pickups: [] })
  const seeds = (failures: readonly string[]): string[] => [...new Set(failures.map((failure) => failure.slice(0, failure.indexOf(':'))))]
  assert.deepEqual(seeds(checkLevel(bare)), ['Seed 1', 'Seed 2', 'Seed 3', 'Seed 4', 'Seed 5'])
  assert.deepEqual(seeds(checkLevel(bare, { seeds: [7, 11] })), ['Seed 7', 'Seed 11'])
  assert.deepEqual(checkLevel(bare, { seeds: [] }), [])

  // A game's numbers: with the limit laid at ten seconds, the pilot's run of the fixture ends unfinished
  const limited = checkLevel(fixtureLevel, { ...one, tuning: { phases: { finish: { limit: 600 } } } })
  assert.ok(said(limited, /^Seed 1: the pilot's run was lost 20% of the way along its course, after 10\.0 seconds\.$/), limited.join(' '))

  // A journey's rule, made here, and what it carries: one that starts the mass at the count it is handed
  const tables: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, fuse: { built: true, tuning: {}, fresh: () => 1, parse: (saved) => saved, begin: (world, carried) => void (world.count = typeof carried === 'number' ? carried : 1) } } }
  assert.deepEqual(checkLevel(fixtureLevel, { ...one, kinds: tables, rules: ['fuse'] }), [])
  // Started at seven hundred, a run with no steering takes three stars, on 700 + 16 − 4 + 16, ÷3, which is 242.
  // And a mass that wide cannot pass a pickup by, so the worst that can be done is 700 + 16 − 3 − 4, ÷2, + 16, ÷3
  assert.equal(Math.floor((Math.floor((700 + 16 - 3 - 4) / 2) + 16) / 3), 123)
  assert.deepEqual(checkLevel(fixtureLevel, { ...one, kinds: tables, rules: ['fuse'], carried: { fuse: 700 } }), ['Seed 1: a run with no steering took three stars.', 'Seed 1: the worst-seeking run finished with 2 stars, on 123.'])
})
