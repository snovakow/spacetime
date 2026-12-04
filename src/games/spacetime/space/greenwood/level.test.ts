import assert from 'node:assert/strict'
import test from 'node:test'
import type { Result, Run } from '../../../../core/index.ts'
import { checkLevel, createRun, isBuilt, playThrough, tickLength, validateLevel } from '../../../../core/index.ts'
import { level } from './level.ts'

const { play } = level
const turn = play.turn ?? { at: 0, to: 0 }

// A run steered by hand: at each tick it steers for the place across the strip that the route gives for where
// the mass is and which way it is heading
function steered(route: (heading: 1 | -1, s: number) => number): Run {
  const run = createRun(level, { seed: 1 })
  while (!run.result) run.advance(tickLength, { steer: route(run.world.heading, run.world.centre.s) / (play.strip.width / 2), pace: 0 })
  return run
}

const line = (name: string, result: Result): string => `${name} ${result.finished ? 'finishes' : `is lost ${Math.round(result.progress * 100)}% along`}, count ${result.count}, ${result.stars} stars, ${result.ticks} ticks`

await test("the level's id is its folder's name", () => {
  assert.equal(level.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(level.name, 'Greenwood')
  assert.ok(isBuilt(level))
})

await test('the level validates', () => {
  assert.deepEqual(validateLevel(level), [])
})

await test('it is a run back: the turn at the head of the valley, and the finish half-way back', () => {
  assert.equal(turn.to, turn.at / 2)
  // So the turn falls two thirds of the way along the course, which takes a minute
  const course = 2 * turn.at - turn.to
  assert.equal(turn.at / course, 2 / 3)
  assert.equal(course / play.speed, 60)
  assert.ok(play.strip.length > turn.at, 'the valley runs on past the turn')
  assert.ok(play.gates.every((gate) => gate.s < turn.at))
})

await test('it passes the checks every level shares, on five seeds', (t) => {
  assert.deepEqual(checkLevel(level), [])
  for (const seed of [1, 2, 3, 4, 5]) {
    const best = playThrough(level, { seed, pilot: true })
    const unsteered = playThrough(level, { seed, pilot: false })
    const worst = playThrough(level, { seed, pilot: 'worst' })
    t.diagnostic(`greenwood, seed ${seed}: ${line('the pilot', best)}; ${line('no steering', unsteered)}; ${line('worst-seeking', worst)}`)
  }
})

await test("the pilot's run turns once, and finishes at the finish place", () => {
  const run = createRun(level, { seed: 1, pilot: true })
  let atTurn = -1
  while (!run.result) {
    const before = run.world.heading
    run.advance(tickLength, { steer: 0, pace: 0 })
    if (run.world.heading !== before) atTurn = run.progress
  }
  const turns: number[][] = []
  run.cues.read(0, (kind, s, _x, _amount, at) => void (kind === 'turn' ? turns.push([s, at]) : 0))
  assert.deepEqual(turns, [[turn.at, run.world.turned]])
  assert.ok(Math.abs(run.world.turned - 2400) <= 1, `it turned in tick ${run.world.turned}`)
  assert.ok(Math.abs(atTurn - 2 / 3) < 1e-9)
  assert.equal(run.world.heading, -1)
  assert.equal(run.world.centre.s, turn.to)
  assert.deepEqual(run.result, { finished: true, count: 111, stars: 2, ticks: run.result.ticks, progress: 1 })
  assert.ok(Math.abs(run.result.ticks - 3600) <= 2, `${run.result.ticks} ticks`)
})

await test("its gates' arithmetic: taken as they come they give the second star, and at their best critical mass", () => {
  const [second, critical] = play.stars
  // As they come, the greater gain at each place: +4, +6, +8, ×2 and ×2 on the way out, +20 and +15 on the way back
  const asTheyCome = (1 + 4 + 6 + 8) * 2 * 2 + 20 + 15
  assert.equal(asTheyCome, 111)
  assert.equal(playThrough(level, { seed: 1 }).count, asTheyCome)
  assert.ok(asTheyCome >= second && asTheyCome < critical)

  // At their best, every gate that adds before either that doubles: the left of the first pair, right of the
  // first wall, the +8, the +15, left of the second wall for the +20; and back along its right for the ×2, then
  // across for the other
  const atBest = (1 + 4 + 6 + 8 + 15 + 20) * 2 * 2
  assert.equal(atBest, 216)
  const best = steered((heading, s) => {
    if (heading === 1) return s < 40 ? -2 : s < 120 ? 2 : s < 200 ? 2.6 : s < 260 ? 2 : -2
    return s > 270 ? 2 : -2
  })
  assert.deepEqual(best.result, { finished: true, count: atBest, stars: 3, ticks: best.result?.ticks, progress: 1 })
  assert.ok(atBest >= critical, 'critical mass can be reached')
  assert.deepEqual(best.world.gates.map((gate) => gate.taken), [true, false, false, true, false, false, true, true, true, true, true, false])
})

await test('it can be lost, and a mass that is not steered loses it', () => {
  // Down the middle line, the first thing met is the gate that takes three
  const unsteered = playThrough(level, { seed: 1, pilot: false })
  assert.deepEqual([unsteered.finished, unsteered.count, unsteered.ticks], [false, 0, 840])
  // The lesser of the first pair is no help: 1 + 2 − 3
  const poor = steered((_heading, s) => (s < 40 ? 2 : 0))
  assert.equal(poor.result?.finished, false)
  assert.ok(Math.abs((poor.result?.progress ?? 0) - 140 / 600) < 1e-3)
  // And the greater of the first pair alone lives through it, to be halved and to lose ten of what is left: no
  assert.deepEqual(steered((_heading, s) => (s < 40 ? -2 : s < 150 ? 0 : s < 220 ? -2.6 : 0)).result?.finished, false)
})

await test('a gate left on the way out is still there on the way back, and each is taken once', () => {
  // Out along the left and back along the right: the two gates of each place between the finish and the turn
  const run = steered((heading) => (heading === 1 ? -2 : 2))
  // +4, ×2, beside the −3, the ÷2 that stands on the left, ×2, +20; and back ×2, +15
  assert.equal(run.result?.count, ((((1 + 4) * 2) / 2) * 2 + 20) * 2 + 15)
  assert.equal(run.result?.count, 75)
  const taken: number[][] = []
  run.cues.read(0, (kind, s, x, _amount, at) => void (kind === 'gate' || kind === 'loss' ? taken.push([s, Math.round(x * 10) / 10, at < run.world.turned ? 1 : -1]) : 0))
  assert.deepEqual(taken, [[20, -2, 1], [85, -2, 1], [180, -2.6, 1], [240, -2, 1], [305, -2, 1], [305, 2, -1], [240, 2, -1]])
})
