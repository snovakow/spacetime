import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Blocker, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import type { SetPieceKind } from '../setPieces/setPiece.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { setPieces } from './setPieces.ts'

// A set piece made here, so that the phase is tested on its own: it stands at a place its data gives, and once
// freed it acts for so many ticks, writing what is left of its act, and stands armed again, as a helper does
const helper: SetPieceKind<{ readonly at: number; readonly lasts: number }> = {
  built: true,
  tuning: {},
  step(world, piece, spec) {
    const state = world.setPieces[piece]
    state.s = spec.at
    if (state.stage !== 'acting') return
    const acted = world.tick - state.since + 1
    state.left = Math.max(0, 1 - acted / spec.lasts)
    if (acted < spec.lasts) return
    state.stage = 'armed'
    state.since = world.tick
    state.left = 1
  },
}

// A verb made here that wears the level's first blocker down from afar, by so much a tick
const chip: Verb<{ readonly by: number }> = {
  built: true,
  tuning: {},
  act(world, spec) {
    const blocker = world.blockers.at(0)
    if (blocker && !blocker.broken) blocker.count -= spec.by
  },
}
const tables: Kinds = { ...kinds, verbs: { chip }, setPieces: { helper } }

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

const binding = (more: Partial<Blocker>): Blocker => ({ count: 10, s: 40, x: 3.5, width: 0.5, frees: { setPieces: [0] }, ...more })
const start = (more: Partial<Play<Specs>>): Run =>
  createRun(levelWith({ gates: [], pickups: [], verb: { kind: 'chip', ...{ by: 1 } }, setPieces: [{ kind: 'helper', id: 'warden', ...{ at: 12, lasts: 30 } }], ...more }), { seed: 1, kinds: tables })

await test('the phase keeps no number of its own, and places each piece before the first tick', () => {
  assert.deepEqual(setPieces.tuning, {})
  assert.deepEqual(tuning.phases.setPieces, {})
  const run = start({ blockers: [binding({})] })
  assert.deepEqual([run.world.setPieces[0].stage, run.world.setPieces[0].s, run.tick], ['armed', 12, 0])
})

await test('a piece is set acting on the tick the blocker that frees it breaks, and not before', () => {
  const run = start({ blockers: [binding({})] })
  const piece = run.world.setPieces[0]
  drive(run, 9)
  assert.equal(piece.stage, 'armed')
  drive(run, 1)
  assert.deepEqual([run.world.blockers[0].broken, run.world.blockers[0].since], [true, 9])
  assert.deepEqual([piece.stage, piece.since], ['acting', 9])
  drive(run, 15)
  assert.ok(piece.left > 0.4 && piece.left < 0.6, `half its act is left: ${piece.left}`)
  drive(run, 15)
  assert.deepEqual([piece.stage, piece.since, piece.left], ['armed', 38, 1])
  // Its blocker is not tied again, so it is not freed again
  drive(run, 120)
  assert.deepEqual([piece.stage, piece.since], ['armed', 38])
})

await test('a piece the turn names is set acting on the tick of the turn', () => {
  const run = start({ turn: { at: 20, to: 10, frees: { setPieces: [0] } } })
  const piece = run.world.setPieces[0]
  while (run.world.turned < 0 && run.tick < 600) drive(run, 1)
  assert.ok(run.world.turned > 0)
  assert.deepEqual([piece.stage, piece.since], ['acting', run.world.turned])
})

await test('a set piece freed a second time acts a second time, its binding tied again only after each act', () => {
  const run = start({ blockers: [binding({ again: true })] })
  const piece = run.world.setPieces[0]
  const blocker = run.world.blockers[0]
  const acts: number[] = []
  const ties: number[] = []
  const armedAgain: number[] = []
  let last = { stage: piece.stage, broken: blocker.broken }
  for (let tick = 0; tick < 200; tick++) {
    drive(run, 1)
    if (piece.stage === 'acting' && last.stage !== 'acting') acts.push(piece.since)
    if (piece.stage === 'armed' && last.stage === 'acting') armedAgain.push(piece.since)
    if (!blocker.broken && last.broken) ties.push(blocker.since)
    last = { stage: piece.stage, broken: blocker.broken }
  }
  // Broken in tick 9 and acting at once; armed again 30 ticks on, and tied again the tick after; worn down again
  // over ten ticks, and freed again
  assert.deepEqual(acts.slice(0, 3), [9, 49, 89])
  assert.deepEqual(armedAgain.slice(0, 3), [38, 78, 118])
  assert.deepEqual(ties.slice(0, 3), [39, 79, 119])
  for (let act = 0; act < 3; act++) {
    assert.ok(armedAgain[act] > acts[act] && ties[act] > armedAgain[act], 'each tie comes only after the act before it')
    assert.ok(acts[act + 1] > ties[act], 'and each act after the tie before it')
  }
})
