import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Play, Specs } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { fall } from './fall.ts'

// A verb made here that wears the level's first blocker down from afar, by so much a tick from a tick the level
// names, so that the binding breaks at a tick the test knows
const chip: Verb<{ readonly by: number; readonly from: number }> = {
  built: true,
  tuning: {},
  act(world, spec) {
    const blocker = world.blockers[0]
    if (!blocker.broken && world.tick >= spec.from) blocker.count -= spec.by
  },
}
const tables: Kinds = { ...kinds, verbs: { chip } }

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

function cuesOf(run: Run, kind: CueKind): { amount: number; tick: number }[] {
  const all: { amount: number; tick: number }[] = []
  run.cues.read(0, (heard, _s, _x, amount, tick) => void (heard === kind ? all.push({ amount, tick }) : 0))
  return all
}

// A tree beside a mass that all but stands still: it falls onto a patch that holds bodies, some of the mass's
// units and nothing else, freed by a binding that breaks in tick 30
function felled(falls = 1): Run {
  const level = levelWith({
    gates: [],
    pickups: [],
    speed: 0.001,
    verb: { kind: 'chip', ...{ by: 1, from: 30 } },
    cast: { post: { kind: 'hold', strength: 2 } },
    bodies: [
      { cast: 'post', s: 3, x: 2, width: 1, count: 6 },
      { cast: 'post', s: 3, x: -3, width: 0.5, count: 2 },
      { cast: 'post', s: 9, x: 2, width: 1, count: 3 },
    ],
    blockers: [{ count: 1, s: 40, x: 3.5, width: 0.5, frees: { setPieces: [0] } }],
    setPieces: [{ kind: 'fall', id: 'tree', ...{ onto: { s: [0, 6], x: [0, 4] }, falls } }],
  } satisfies Partial<Play<Specs>>)
  return createRun(level, { seed: 1, kinds: tables, mass: 200 })
}

await test('a fall has its own number, and stands on its patch from before the first tick', () => {
  assert.deepEqual(tuning.kinds.setPieces.fall, { falls: 1.5 })
  const run = felled()
  const tree = run.world.setPieces[0]
  assert.deepEqual([tree.stage, tree.left, tree.s, tree.x, tree.state[0], tree.state[1]], ['armed', 1, 3, 2, 6, 4])
})

await test('a fall removes exactly what stands under it at impact', () => {
  const run = felled(1)
  const tree = run.world.setPieces[0]
  drive(run, 31)
  assert.deepEqual([run.world.blockers[0].broken, run.world.blockers[0].since], [true, 30])
  assert.deepEqual([tree.stage, tree.since], ['acting', 30])
  // What is left of the fall goes down with the world's seconds
  const lefts: number[] = []
  for (let tick = 0; tick < 58; tick++) {
    drive(run, 1)
    lefts.push(tree.left)
  }
  assert.ok(lefts.every((left, at) => left > 0 && (at === 0 || left < lefts[at - 1])), 'it falls steadily, and has not landed')
  // The tick before the impact: what stands on the patch then is what goes
  const bodies = run.world.bodies
  const onPatch = (s: number, x: number): boolean => s >= 0 && s <= 6 && x >= 0 && x <= 4
  let crushed = 0
  let standing = 0
  for (let row = 0; row < bodies.count; row++) {
    if (onPatch(bodies.s[row], bodies.x[row])) crushed += bodies.strength[row]
    else standing += 1
  }
  const units = run.world.units
  let taken = 0
  for (let row = 0; row < units.count; row++) if (onPatch(units.s[row], units.x[row])) taken += units.strength[row]
  assert.equal(crushed, 12)
  assert.ok(taken > 0 && taken < run.count, `${taken} of the mass stands on the patch`)
  const count = run.count
  drive(run, 1)
  assert.deepEqual([tree.stage, tree.left, tree.since], ['done', 0, 89])
  assert.equal(bodies.count, standing)
  for (let row = 0; row < bodies.count; row++) assert.equal(onPatch(bodies.s[row], bodies.x[row]), false)
  assert.equal(run.count, count - taken)
  assert.deepEqual(cuesOf(run, 'collapse'), [{ amount: 12, tick: 89 }])
  assert.deepEqual(cuesOf(run, 'loss'), [{ amount: taken, tick: 89 }])
  // The first group's tally is what stood of it off the patch, none
  assert.equal(run.world.groups[0], 0)
  // Done, it does nothing more
  drive(run, 120)
  assert.equal(cuesOf(run, 'collapse').length, 1)
})

await test('felling it is worth the bodies on its patch less the units there, and nothing once it has fallen', () => {
  const run = felled(1)
  drive(run, 1)
  const units = run.world.units
  let mine = 0
  for (let row = 0; row < units.count; row++) if (units.s[row] >= 0 && units.s[row] <= 6 && units.x[row] >= 0 && units.x[row] <= 4) mine += units.strength[row]
  assert.equal(fall.weigh?.(run.world, 0), 12 - mine)
  drive(run, 120)
  assert.equal(fall.weigh?.(run.world, 0), 0)
})

await test("a fall's faults are found in its data", () => {
  const faults = (onto: { readonly s: readonly [number, number]; readonly x?: readonly [number, number] }, freed = true): readonly string[] =>
    validateLevel(levelWith({ gates: [], pickups: [], blockers: freed ? [{ count: 1, s: 40, x: 3, width: 1, frees: { setPieces: [0] } }] : [], setPieces: [{ kind: 'fall', id: 'tree', onto }] }))
  assert.deepEqual(faults({ s: [10, 20] }), [])
  assert.match(faults({ s: [20, 10] }).join(), /ends at 10, no further than it starts/)
  assert.match(faults({ s: [490, 520] }).join(), /off the strip/)
  assert.match(faults({ s: [10, 20], x: [1, 6] }).join(), /from 1 to 6, which is not a stretch of it/)
  assert.match(faults({ s: [10, 20] }, false).join(), /nothing frees it/)
})
