import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { longAgo } from '../world.ts'

// The fixture's strip with one wall the whole way along it, a unit right of the middle, which stands open from
// two seconds in to four
const windowed = levelWith({ gates: [], pickups: [], strip: { length: 500, width: 8, walls: [{ s: [0, 500], x: 1, open: { from: 2, to: 4 } }] } })

const drive = (run: Run, ticks: number, steer: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

// Read this way, so that a place once found is not taken by the compiler for where the centre stays
const across = (run: Run): number => run.world.centre.x

await test('a wall opens and shuts by its window, and lets the mass through only while it is open', () => {
  const run = createRun(windowed, { seed: 1 })
  const wall = run.world.walls[0]
  assert.equal(wall.open, false)
  assert.equal(wall.since, longAgo)

  // Steered hard at the right edge, the centre is stopped just short of the wall
  drive(run, 90, 1)
  assert.equal(wall.open, false)
  assert.ok(across(run) < 1 && across(run) > 0.99, `stopped at ${across(run)}`)

  // It opens two seconds in, give or take the tick the sum of sixtieths falls in, and the centre goes through
  let opened = -1
  for (let tick = 90; tick < 180 && opened < 0; tick++) {
    drive(run, 1, 1)
    if (wall.open) opened = run.tick - 1
  }
  assert.ok(Math.abs(opened - 120) <= 1, `opened in tick ${opened}`)
  assert.equal(wall.since, opened)
  drive(run, 30, 1)
  assert.equal(across(run), 4)

  // It shuts four seconds in, with the mass on its right, and holds it there
  drive(run, 120, 1)
  assert.equal(wall.open, false)
  assert.ok(Math.abs(wall.since - 240) <= 1, `shut in tick ${wall.since}`)
  drive(run, 60, -1)
  assert.equal(across(run), 1, 'a place on the wall is on its right')
  assert.ok([...run.world.units.x.subarray(0, run.world.units.count)].every((x) => x > 1))
})

await test('a window is in the world\'s seconds, so a faster pace opens it sooner', () => {
  const hurried: Kinds = { ...kinds, journeyRules: { ...kinds.journeyRules, pace: { built: true, tuning: {}, fresh: () => null, parse: () => null, begin: (world) => void (world.pace = 2) } } }
  const run = createRun(windowed, { seed: 1, kinds: hurried, rules: ['pace'] })
  drive(run, 58, 1)
  assert.equal(run.world.walls[0].open, false)
  drive(run, 4, 1)
  assert.equal(run.world.walls[0].open, true)
  assert.ok(Math.abs(run.world.walls[0].since - 60) <= 1)
})

await test('a wall with no window stays shut, and is no bar before it starts or after it ends', () => {
  const level = levelWith({ gates: [], pickups: [], strip: { length: 500, width: 8, walls: [{ s: [50, 100], x: 0 }] } })
  const run = createRun(level, { seed: 1 })
  // Before the wall the centre crosses the middle line freely, and comes to the wall on its left
  drive(run, 60, 1)
  assert.equal(across(run), 4)
  drive(run, 270, -1)
  assert.equal(across(run), -4)
  assert.ok(run.world.centre.s > 50)
  // Beside the wall it cannot cross to the right
  drive(run, 60, 1)
  assert.ok(run.world.centre.s > 60 && run.world.centre.s < 70)
  assert.ok(across(run) < 0 && across(run) > -0.01, `stopped at ${across(run)}`)
  assert.equal(run.world.walls[0].open, false)
  // Past its end it can
  drive(run, 300, 1)
  assert.ok(run.world.centre.s > 100)
  assert.equal(across(run), 4)
})

await test('a mass that is not steered, on a wall\'s own line, runs along its right', () => {
  const level = levelWith({ gates: [], pickups: [], strip: { length: 500, width: 8, walls: [{ s: [50, 100], x: 0 }] } })
  const run = createRun(level, { seed: 1, mass: 30 })
  drive(run, 450, 0)
  assert.equal(across(run), 0)
  assert.ok(run.world.centre.s > 70 && run.world.centre.s < 80)
  assert.ok([...run.world.units.x.subarray(0, run.world.units.count)].every((x) => x > 0), 'every unit stands right of the wall')
})
