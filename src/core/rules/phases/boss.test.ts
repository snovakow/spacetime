import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import type { Element } from '../elements/element.ts'
import { levelWith } from '../fixture.ts'
import type { Boss, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { boss as phase } from './boss.ts'

// An element made here, so that a boss's attacks are tested on their own: once begun it warns for ten ticks and
// is done, counting each tick it is stepped in its first number
const jab: Element = {
  built: true,
  tuning: {},
  footprint: 'none',
  step(world, hazard) {
    const state = world.hazards[hazard]
    state.state[0] += 1
    if (state.stage === 'waiting') {
      state.stage = 'warning'
      state.since = world.tick
    } else if (state.stage === 'warning' && world.tick - state.since >= 10) {
      state.stage = 'done'
      state.since = world.tick
    }
  },
}
const tables: Kinds = { ...kinds, elements: { ...kinds.elements, jab } }

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run, kind: CueKind): { s: number; amount: number; tick: number }[] {
  const all: { s: number; amount: number; tick: number }[] = []
  run.cues.read(0, (heard, s, _x, amount, tick) => void (heard === kind ? all.push({ s, amount, tick }) : 0))
  return all
}

const bossAt = (s: number, more: Partial<Boss<Specs>> = {}): Boss<Specs> => ({ s, x: 0, health: 40, toll: 0, attacks: [], ...more })
const start = (more: Partial<Play<Specs>>, mass = 1): Run => createRun(levelWith({ gates: [], pickups: [], ...more }), { seed: 1, kinds: tables, mass })

await test('the phase has its own numbers', () => {
  assert.deepEqual(phase.tuning, { size: 2.4, range: 60, rest: 2 })
  assert.deepEqual(tuning.phases.boss, { size: 2.4, range: 60, rest: 2 })
})

await test('the first boss is in play from the start, and a level with none has none', () => {
  const run = start({ bosses: [bossAt(100), bossAt(200, { health: 60 })] })
  const first = run.world.boss
  assert.ok(first)
  assert.deepEqual([first.index, first.health, first.s, first.x, first.attack], [0, 40, 100, 0, -1])
  assert.equal(start({}).world.boss, null)
})

await test('a boss takes its toll from a mass that touches it, loses as much, and falls at zero', () => {
  // A slow mass with no verb runs into a boss on its line: it pays the toll a second while any unit stands at it
  const run = start({ speed: 1, bosses: [bossAt(6, { health: 30, toll: 12 })] }, 200)
  let touched = -1
  while (run.world.boss && run.tick < 1200) {
    const before = run.world.boss.health
    drive(run, 1)
    if (touched < 0 && run.world.boss && run.world.boss.health < before) touched = run.tick - 1
  }
  assert.ok(touched > 0, 'it was touched')
  assert.equal(run.world.boss, null)
  const [fell] = cuesOf(run, 'kill')
  assert.deepEqual([fell.s, fell.amount], [6, 30])
  // Thirty of health at twelve a second is two and a half seconds of touching, and the mass paid as much
  const seconds = (fell.tick - touched + 1) * tickLength
  assert.ok(Math.abs(seconds - 2.5) <= 2 * tickLength, `it fell after ${seconds} seconds of touching`)
  assert.equal(200 - run.count, 30)
  assert.equal(cuesOf(run, 'loss').reduce((sum, cue) => sum + cue.amount, 0), 30)
})

await test('a boss takes the shots that reach it, and a second stands only once the first has fallen', () => {
  // The mass fires up the strip: the first boss stands in range and in its line, the second further on
  const run = start({ verb: { kind: 'fire' }, bosses: [bossAt(30, { health: 50 }), bossAt(60, { health: 80 })] }, 300)
  const first = run.world.boss
  let seen = first
  const order: number[] = []
  while (run.world.boss && run.tick < 3000) {
    drive(run, 1)
    if (run.world.boss !== seen) {
      order.push(run.tick - 1)
      seen = run.world.boss
      if (seen) {
        // The second comes on whole, in the tick the first fell
        assert.deepEqual([seen.index, seen.health, seen.s], [1, 80, 60])
      }
    }
    if (run.world.boss?.index === 0) assert.ok(run.world.boss.health <= 50)
  }
  assert.equal(first?.health, 0)
  const kills = cuesOf(run, 'kill').filter((cue) => cue.s === 30 || cue.s === 60)
  assert.deepEqual(kills.map((cue) => [cue.s, cue.amount]), [[30, 50], [60, 80]])
  assert.deepEqual(order, kills.map((cue) => cue.tick))
  // The hits on the first add up to its health
  const hits = cuesOf(run, 'hit').filter((cue) => cue.s === 30)
  assert.ok(Math.abs(hits.reduce((sum, cue) => sum + cue.amount, 0) - 50) < 1e-3)
})

await test('a boss attacks while the mass stands within range, one attack after another with a rest between, each only while its window is open', () => {
  const attacks = [{ kind: 'jab' }, { kind: 'jab', open: { from: 0, to: 4.5 } }]
  const run = start({ hazards: [{ kind: 'jab', open: { from: 50, to: 51 } }], bosses: [bossAt(100, { attacks })], tuning: { phases: { boss: { range: 70, rest: 1 } } } })
  const begun: [number, number][] = []
  let last = -1
  for (let tick = 0; tick < 60 * 12; tick++) {
    drive(run, 1)
    const attack = run.world.boss?.attack ?? -1
    if (attack >= 0 && attack !== last) begun.push([run.tick - 1, attack])
    if (attack >= 0 && last >= 0 && attack !== last) assert.fail('an attack began while another was under way')
    last = attack
  }
  // In range once the centre passes 30, at three seconds: the first attack (place 1, after the level's own
  // hazard), ten ticks of it and a second of rest, then the second (place 2), whose window shuts at 4.5 seconds,
  // so the next is the first again, and so on, the second passed over with its window shut
  assert.ok(begun.length >= 4)
  assert.ok(begun[0][0] >= 178 && begun[0][0] <= 181, `the first began at ${begun[0][0]}`)
  assert.deepEqual(begun.slice(0, 4).map(([, place]) => place), [1, 2, 1, 1])
  for (let at = 1; at < begun.length; at++) assert.ok(begun[at][0] - begun[at - 1][0] >= 10 + 60, 'a rest of a second between')
  // Out of range past 170, so none begins after that
  assert.ok(begun.every(([tick]) => tick * tickLength * 10 <= 170 + 0.2))
  // The level's own hazard is not the boss's: it was stepped only in its own window
  assert.ok(run.world.hazards[0].state[0] === 0)
})
