import assert from 'node:assert/strict'
import test from 'node:test'
import type { Result, Run, World } from '../../../../core/index.ts'
import { checkLevel, createRun, isBuilt, playThrough, tickLength, validateLevel } from '../../../../core/index.ts'
import { level } from './level.ts'

assert.ok(isBuilt(level))
const { play } = level
const groups = play.bodies ?? []
// The four shoals the clot holds, and the nest at the wound
const shoals = [11, 12, 13, 14]
const nest = 15

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

// Each group's number as the level counts it
const tallies = (world: World): number[] => groups.map((_, group) => world.groups[group * 3])

// The groups that have a marked body standing, and those that have one unmarked
function marks(world: World): { marked: number[]; unmarked: number[] } {
  const each = groups.map(() => [false, false])
  const bodies = world.bodies
  for (let row = 0; row < bodies.count; row++) each[bodies.group[row]][bodies.state[row * 4 + 2] !== 0 ? 0 : 1] = true
  return { marked: each.flatMap((one, group) => (one[0] ? [group] : [])), unmarked: each.flatMap((one, group) => (one[1] ? [group] : [])) }
}

// The level with a mass that all but stands still, so that every colony is left alone to the end
const left = (): Run => createRun({ ...level, play: { ...play, speed: 0.001 } }, { seed: 1 })

// A run steered by hand: at each tick it steers for the place across the strip that the route gives for where
// the mass is
function steered(route: (s: number) => number): Result {
  const run = createRun(level, { seed: 1 })
  while (!run.result) run.advance(tickLength, { steer: route(run.world.centre.s) / (play.strip.width / 2), pace: 0 })
  return run.result
}

await test("the level's id is its folder's name, and it is built and validates", () => {
  assert.equal(level.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(level.name, 'Splinter')
  assert.equal(level.look, 'splinter')
  assert.deepEqual(validateLevel(level), [])
})

await test('it is placed on all three axes, by a size, a date and a clock, each with its source', () => {
  assert.deepEqual(level.place, { size: 1e-5, date: -500_000_000, clock: 1 })
  assert.deepEqual(Object.keys(level.sources ?? {}).sort(), ['clock', 'date', 'size'])
  for (const source of Object.values(level.sources ?? {})) assert.match(source, /\(Wikipedia, [A-Z][a-z ]+\)$/)
})

await test('it passes the checks every level shares', () => {
  assert.deepEqual(checkLevel(level), [])
})

await test('it plays by engulf, with prey by mark, colonies that multiply, one pulse and one clot', () => {
  assert.deepEqual(play.verb, { kind: 'engulf' })
  assert.equal(play.prey?.kind, 'marked')
  assert.deepEqual(Object.entries(play.cast ?? {}).map(([name, cast]) => [name, cast.kind]), [['germ', 'multiply'], ['bloom', 'multiply'], ['swimmer', 'advance'], ['nest', 'multiply']])
  assert.deepEqual(play.hazards, [{ kind: 'pulse', surge: 1.5, lasts: 0.45, every: 1 }])
  assert.equal(play.blockers?.length, 1)
  // Every group is counted, so a colony's number is seen to double, and only the shoals are held
  assert.ok(groups.every((group) => group.counted))
  assert.deepEqual(groups.flatMap((group, place) => (group.held ? [place] : [])), shoals)
  assert.deepEqual(play.blockers?.[0].frees, { bodies: shoals })
})

await test('the pulse carries the mass: the course takes 57.5 seconds, where ten a second alone would take 64', () => {
  const pulsed = playThrough(level, { seed: 1, pilot: true })
  const plain = playThrough({ ...level, play: { ...play, hazards: [] } }, { seed: 1, pilot: true })
  assert.equal(pulsed.ticks, 3449)
  assert.equal(plain.ticks, 3841)
  // A level ends a tick past its course's length over its speed, and the two finish alike
  assert.ok(pulsed.finished && plain.finished)
})

await test('a colony left alone doubles every four seconds, up to the most its kind grows to', () => {
  const run = left()
  const seen: number[][] = []
  for (const second of [0, 4, 8, 12, 16, 20, 56]) {
    drive(run, second * 60 + 1 - run.tick)
    seen.push(tallies(run.world))
  }
  assert.deepEqual(seen, [
    [4, 3, 1, 6, 6, 6, 5, 6, 3, 4, 6, 60, 60, 80, 80, 10],
    [8, 6, 2, 12, 12, 12, 10, 12, 6, 8, 12, 60, 60, 80, 80, 20],
    [16, 12, 4, 24, 24, 24, 20, 24, 12, 16, 24, 60, 60, 80, 80, 40],
    [24, 24, 8, 24, 24, 24, 40, 24, 24, 32, 24, 60, 60, 80, 80, 80],
    [24, 24, 16, 24, 24, 24, 80, 24, 48, 64, 24, 60, 60, 80, 80, 160],
    // Twenty seconds in every colony is as large as its kind grows: a germ's 24, a bloom's 96, the nest's 320
    [24, 24, 24, 24, 24, 24, 96, 24, 96, 96, 24, 60, 60, 80, 80, 320],
    [24, 24, 24, 24, 24, 24, 96, 24, 96, 96, 24, 60, 60, 80, 80, 320],
  ])
  // And the crowd has room for all of it
  assert.equal(run.world.bodies.count, 1080)
  assert.ok(run.world.bodies.count < run.world.bodies.capacity)
})

await test('the marks come as the level says: four groups from the start, and five more as the mass would come up to them', () => {
  const run = left()
  const seen: [second: number, marked: number[]][] = []
  for (let second = 0; second <= 56; second++) {
    drive(run, second * 60 + 1 - run.tick)
    const { marked } = marks(run.world)
    if (JSON.stringify(seen.at(-1)?.[1]) !== JSON.stringify(marked)) seen.push([second, marked])
  }
  // A mark set in a second's first tick is read here a second on
  assert.deepEqual(seen, [
    [0, [0, 5, 6, 11]],
    [9, [0, 3, 5, 6, 11]],
    [27, [0, 3, 5, 6, 8, 11]],
    [31, [0, 3, 5, 6, 8, 9, 11]],
    [48, [0, 3, 5, 6, 8, 9, 11, 14]],
    [52, [0, 3, 5, 6, 8, 9, 11, 14, nest]],
  ])
  // A group is marked whole or not at all, and six are never marked
  const { marked, unmarked } = marks(run.world)
  assert.deepEqual(unmarked, [1, 2, 4, 7, 10, 12, 13])
  assert.equal(marked.length + unmarked.length, groups.length)
})

// The pilot's run on the first seed under the journey's rule, played once: its result and its cues but for what it
// eats and what it loses
const pilots = (() => {
  const run = createRun(level, { seed: 1, pilot: true, rules: ['fuse'] })
  const cues: { kind: string; s: number; amount: number; tick: number }[] = []
  let seen = 0
  let most = 0
  const shoalsAt: number[][] = []
  while (!run.result) {
    drive(run, 1)
    most = Math.max(most, run.world.bodies.count)
    if (run.tick === 60 || run.tick === 2369 || run.tick === 2430) shoalsAt.push(shoals.map((group) => run.world.groups[group * 3 + 1]))
    seen = run.cues.read(seen, (kind, s, _x, amount, tick) => void (['gate', 'break', 'star', 'critical', 'finish'].includes(kind) ? cues.push({ kind, s, amount, tick }) : 0))
  }
  return { run, result: run.result, cues, most, shoalsAt }
})()

await test('what its gates and its colonies can give: the pilot ends on 1,468, past critical mass, and so critical mass can be reached', () => {
  const { result, cues, most } = pilots
  assert.deepEqual(result, { finished: true, count: 1468, stars: 3, ticks: 3449, progress: 1 })
  assert.ok(result.count >= play.stars[1])
  // The gates it takes, each by what it gave: the swerve at 190 takes the doubling and the small gain both, and
  // the swinging doubling past the clot gives more than everything before it
  assert.deepEqual(
    cues.filter((cue) => cue.kind === 'gate').map((cue) => [cue.s, cue.amount]),
    [[20, 4], [95, 12], [190, 63], [196, 20], [268, 146], [330, 30], [448, 504]],
  )
  assert.deepEqual(cues.slice(-5).map((cue) => [cue.kind, cue.amount]), [['star', 1], ['star', 2], ['star', 3], ['critical', 1468], ['finish', 1468]])
  // No colony was ever refused room
  assert.ok(most < pilots.run.world.bodies.capacity, `the most bodies at once were ${most}`)
  // What the journey carries on from it: the whole mass, and the three stars that give the next level its head start
  assert.deepEqual(pilots.run.carry(null), { fuse: { mass: 1468, stars: 3 } })
})

await test('the change in the last third: the clot costs ten, and what it held comes loose and swims at the mass', () => {
  const { cues, shoalsAt } = pilots
  const broke = cues.find((cue) => cue.kind === 'break')
  assert.deepEqual(broke, { kind: 'break', s: 440, amount: 10, tick: 2369 })
  // The clot stands 440 of 640 along, at the start of the last third
  assert.ok(440 / play.strip.length > 2 / 3 && 440 / play.strip.length < 0.7)
  // Until it breaks the shoals stand where they were laid, and a second after it each has swum three units
  const [early, atBreak, later] = shoalsAt
  assert.deepEqual(atBreak, early)
  for (const [place, s] of atBreak.entries()) assert.ok(Math.abs(s - [520, 520, 600, 600][place]) < 0.2, `shoal ${place} was laid at ${s}`)
  for (const [place, s] of later.entries()) assert.ok(Math.abs(atBreak[place] - s - 3) < 0.2, `shoal ${place} stands at ${s}`)
})

await test('the level has no chance in it, so a run ends alike on every seed', () => {
  for (const seed of [2, 3, 4, 5]) assert.deepEqual(playThrough(level, { seed, pilot: true }), pilots.result)
})

await test('the other ways of playing it: keeping left takes two stars, and a mass that is not steered, or is steered badly, is lost', () => {
  assert.deepEqual(steered(() => -2.5), { finished: true, count: 620, stars: 2, ticks: 3449, progress: 1 })
  // Not steered, the one germ on the middle line has become four by the time the mass comes to it
  const unsteered = playThrough(level, { seed: 1, pilot: false })
  assert.deepEqual([unsteered.finished, unsteered.count, unsteered.ticks], [false, 0, 615])
  // Keeping right, the first threat, three become six, takes a mass of three
  const right = steered(() => 2.5)
  assert.deepEqual([right.finished, right.count], [false, 0])
  const worst = playThrough(level, { seed: 1, pilot: 'worst' })
  assert.deepEqual([worst.finished, worst.count, worst.ticks], [false, 0, 262])
})
