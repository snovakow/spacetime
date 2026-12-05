import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { GateKind } from '../gates/gate.ts'
import type { GateWay } from '../gateWays/way.ts'
import type { Gate, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run, RunOptions } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { gates } from './gates.ts'

// A kind and ways made here, so that the phase is tested on its own and stays so however the registry's kinds
// are built. The kind adds its amount, which may be below nothing, and notes each time it is asked on being taken
const asked: string[] = []
const sum: GateKind<{ readonly by: number }, { bonus: number }> = {
  built: true,
  tuning: { bonus: 0 },
  apply: (count, spec, numbers) => count + spec.by + numbers.bonus,
  label: (spec) => `${spec.by}`,
  take: (world, gate, spec, numbers) => void asked.push(`gate ${gate} by ${spec.by} bonus ${numbers.bonus} at ${world.tick}`),
}
// One of a pair: taking it takes its twin too
const twin: GateWay<{ readonly of: number }> = { built: true, tuning: {}, taken: (world, _gate, spec) => void (world.gates[spec.of].taken = true) }
// On offer from a time on
const late: GateWay<{ readonly from: number }> = { built: true, tuning: {}, offered: (world, _gate, spec) => world.time >= spec.from }
// Slid across the strip, by a number of its own
const slid: GateWay<{ readonly to: number }, { nudge: number }> = { built: true, tuning: { nudge: 0.5 }, move: (world, gate, spec, numbers) => void (world.gates[gate].x = spec.to + numbers.nudge) }
const hurry: Kinds['journeyRules'][string] = { built: true, tuning: {}, fresh: () => 1, parse: (saved) => (typeof saved === 'number' ? saved : 1), begin: (world, carried) => void (world.pace = typeof carried === 'number' ? carried : 1) }
const tables: Kinds = { ...kinds, gates: { sum }, gateWays: { twin, late, slid }, journeyRules: { ...kinds.journeyRules, pace: hurry } }

const gate = (by: number, s: number, x = 0, ways?: Gate<Specs>['ways']): Gate<Specs> & { by: number } => ({ kind: 'sum', by, s, x, width: 3, ...(ways ? { ways } : {}) })
const play = (list: readonly Gate<Specs>[], more: Partial<Play<Specs>> = {}): Run => start(list, {}, more)

function start(list: readonly Gate<Specs>[], options: Partial<RunOptions>, more: Partial<Play<Specs>> = {}): Run {
  return createRun(levelWith({ gates: list, pickups: [], ...more }), { seed: 1, kinds: tables, ...options })
}

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run, ...only: CueKind[]): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => void (only.length === 0 || only.includes(kind) ? all.push({ kind, s, x, amount, tick }) : 0))
  return all
}

await test('a gate is taken when the centre crosses it, and gives what its kind says', () => {
  const run = play([gate(5, 20, 1)])
  drive(run, 119)
  assert.equal(run.count, 1, 'not before the centre is there')
  assert.equal(run.world.gates[0].taken, false)
  drive(run, 2)
  assert.equal(run.count, 6)
  assert.equal(run.world.gates[0].taken, true)
  const cues = cuesOf(run)
  assert.equal(cues.length, 1)
  assert.deepEqual({ ...cues[0], tick: 0 }, { kind: 'gate', s: 20, x: 1, amount: 5, tick: 0 })
  assert.ok(Math.abs(cues[0].tick - 120) <= 1, `taken in tick ${cues[0].tick}`)
})

await test('a gate is used once', () => {
  const run = play([gate(5, 20)])
  drive(run, 600)
  assert.equal(run.count, 6)
  assert.equal(cuesOf(run, 'gate', 'loss').length, 1)
})

await test('a gate the centre passes beside is left, however wide the mass', () => {
  // The gate reaches from 1 to 4 across, and the centre passes at 0.9 and then at 1
  const beside = start([gate(5, 20, 2.5)], { mass: 200 })
  drive(beside, 5, 0.225)
  assert.ok(Math.abs(beside.world.centre.x - 0.9) < 1e-9)
  drive(beside, 200, 0.225)
  assert.equal(beside.count, 200)
  assert.equal(beside.world.gates[0].taken, false)
  const inside = start([gate(5, 20, 2.5)], { mass: 200 })
  drive(inside, 200, 0.25)
  assert.equal(inside.count, 205)
})

await test('a gate that lowers the count queues a loss with what it took, and one that leaves it queues a gate with nothing', () => {
  const run = start([gate(-3, 20), gate(0, 30), gate(-50, 40)], { mass: 10 })
  drive(run, 200)
  assert.equal(run.count, 7)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.s, cue.amount]), [['loss', 20, 3], ['gate', 30, 0]])
  drive(run, 100)
  assert.equal(run.count, 0, 'a gate takes no more than there is')
  assert.deepEqual(cuesOf(run, 'loss').map((cue) => cue.amount), [3, 7])
})

await test('a gate that empties the mass loses the level', () => {
  const run = play([gate(-3, 20), gate(5, 30)])
  drive(run, 240)
  assert.deepEqual(run.result, { finished: false, count: 0, stars: 0, ticks: run.result?.ticks, progress: run.result?.progress })
  assert.ok(Math.abs((run.result?.ticks ?? 0) - 121) <= 1)
  assert.ok(Math.abs((run.result?.progress ?? 0) - 0.04) < 1e-3)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['loss', 1], ['lost', 0]])
  assert.equal(run.world.units.count, 0)
  assert.ok(Math.abs(run.world.centre.s - 20) < 0.2, 'the mass is gone, and goes no further')
  assert.equal(run.world.gates[1].taken, false)
})

await test('a shielded mass loses nothing at a gate, which is used all the same', () => {
  const run = start([gate(-3, 20), gate(5, 30)], { mass: 10 })
  run.world.shield = 9
  drive(run, 150)
  assert.equal(run.count, 10)
  assert.equal(run.world.gates[0].taken, true)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['gate', 0]])
  drive(run, 60)
  assert.equal(run.count, 15, 'a shield keeps nothing from being given')
})

await test('the kind is asked once, as the gate is taken, with its numbers as the run holds them', () => {
  asked.length = 0
  const run = start([gate(5, 20)], { tuning: { kinds: { gates: {} } } })
  drive(run, 300)
  assert.equal(asked.length, 1)
  assert.match(asked[0], /^gate 0 by 5 bonus 0 at 1(19|20|21)$/)
  // A number of the kind's own, changed for the run, is what its arithmetic is done with
  asked.length = 0
  const richer: Kinds = { ...tables, gates: { sum: { ...sum, tuning: { bonus: 2 } } } }
  const more = createRun(levelWith({ gates: [gate(5, 20)], pickups: [] }), { seed: 1, kinds: richer })
  drive(more, 300)
  assert.equal(more.count, 8)
  assert.match(asked[0], /^gate 0 by 5 bonus 2 at /)
})

await test('a gate left on the way out is taken on the way back, and one taken on the way out is not taken again', () => {
  const run = play([gate(5, 150, -2.5), gate(7, 200, 2.5)], { turn: { at: 300, to: 100 } })
  // Out along the left, over the first gate and beside the second
  while (run.world.heading === 1) drive(run, 1, -0.5)
  assert.equal(run.count, 6)
  assert.deepEqual(run.world.gates.map((one) => one.taken), [true, false])
  // Back along the right for the second, then across to the left over the first again
  while (run.world.centre.s > 190) drive(run, 1, 0.5)
  assert.equal(run.count, 13)
  while (!run.result) drive(run, 1, -0.5)
  assert.equal(run.result.count, 13)
  assert.deepEqual(cuesOf(run, 'gate').map((cue) => [cue.s, cue.amount, cue.tick < run.world.turned]), [[150, 5, true], [200, 7, false]])
})

await test('a gate at the turn itself is taken as the mass comes to it, once', () => {
  const run = play([gate(5, 300)], { turn: { at: 300, to: 100 } })
  while (!run.result) drive(run, 1)
  assert.equal(run.result.count, 6)
  assert.deepEqual(cuesOf(run, 'gate').map((cue) => cue.tick), [run.world.turned])
})

await test('of a pair, as a way made here, the other side gives nothing more once one is taken', () => {
  const left = gate(5, 150, -2.5, { twin: { of: 1 } })
  const right = gate(7, 150, 2.5, { twin: { of: 0 } })
  const run = play([left, right], { turn: { at: 300, to: 100 } })
  while (run.world.heading === 1) drive(run, 1, -0.5)
  assert.equal(run.count, 6)
  assert.deepEqual(run.world.gates.map((one) => one.taken), [true, true])
  while (!run.result) drive(run, 1, 0.5)
  assert.equal(run.result.count, 6)
  assert.equal(cuesOf(run, 'gate').length, 1)
})

await test('a gate that is not on offer is left as it is, to be taken when it is', () => {
  // On offer from twenty seconds in, which is on the way out for neither crossing but the second
  const run = play([gate(5, 150, 0, { late: { from: 20 } })], { turn: { at: 300, to: 100 } })
  while (run.world.heading === 1) drive(run, 1)
  assert.equal(run.count, 1)
  assert.equal(run.world.gates[0].taken, false)
  while (!run.result) drive(run, 1)
  assert.equal(run.result.count, 6)
})

await test('a gate is taken where it stands this tick, which a way may move, by its own numbers', () => {
  const run = play([gate(5, 20, -2.5, { slid: { to: 2 } })])
  drive(run, 60, 0.625)
  assert.equal(run.world.gates[0].x, 2.5)
  drive(run, 120, 0.625)
  assert.equal(run.count, 6, 'the centre crossed at 2.5, where the gate was slid to')
  assert.equal(cuesOf(run, 'gate')[0].x, 2.5)
  const missed = play([gate(5, 20, -2.5, { slid: { to: 2 } })])
  drive(missed, 180, -0.625)
  assert.equal(missed.count, 1, 'and not at -2.5, where the level placed it')
})

await test('a sealed gate is passed over, each way', () => {
  // Sealed behind a blocker that stands beside the course, which nothing here breaks: a turn that freed the
  // gate would unseal it on the way back
  const run = play([gate(5, 150), gate(7, 200)], { turn: { at: 300, to: 100 }, blockers: [{ count: 10, s: 250, x: 3.5, width: 0.5, frees: { gates: [0] } }] })
  assert.deepEqual(run.world.gates.map((one) => one.sealed), [true, false])
  while (!run.result) drive(run, 1)
  assert.equal(run.result.count, 8)
  assert.deepEqual(run.world.gates.map((one) => one.taken), [false, true])
  // Once something frees it, it is taken as any other
  const freed = play([gate(5, 150), gate(7, 200)], { turn: { at: 300, to: 100, frees: { gates: [0] } } })
  while (freed.world.heading === 1) drive(freed, 1)
  freed.world.gates[0].sealed = false
  while (!freed.result) drive(freed, 1)
  assert.equal(freed.result.count, 13)
})

await test('a faster pace multiplies what a gate gives, by the number the phase keeps, and leaves what one takes', () => {
  assert.deepEqual(gates.tuning, { gain: 1, pays: 1 })
  assert.deepEqual(tuning.phases.gates, { gain: 1, pays: 1 })
  const list = [gate(5, 20), gate(-2, 40), gate(4, 60)]
  const counts = (options: Partial<RunOptions>): number[] => {
    const run = start(list, { rules: ['pace'], ...options })
    const seen: number[] = []
    while (run.world.centre.s < 80) {
      drive(run, 1)
      if (seen.at(-1) !== run.count) seen.push(run.count)
    }
    return seen
  }
  assert.deepEqual(counts({}), [1, 6, 4, 8])
  assert.deepEqual(counts({ carried: { pace: 2 } }), [1, 11, 9, 17], 'at twice the pace a gate gives twice as much')
  assert.deepEqual(counts({ carried: { pace: 1.5 } }), [1, 8, 6, 12], 'and what is no whole unit is dropped')
  assert.deepEqual(counts({ carried: { pace: 0.5 } }), [1, 6, 4, 8], 'a slower pace costs nothing')
  assert.deepEqual(counts({ carried: { pace: 2 }, tuning: { phases: { gates: { pays: 0.5 } } } }), [1, 8, 6, 12])
  assert.deepEqual(counts({ carried: { pace: 2 }, tuning: { phases: { gates: { pays: 0 } } } }), [1, 6, 4, 8])
})

await test('the gain is a factor on what a gate gives, which a trait may raise', () => {
  const run = start([gate(5, 20), gate(-2, 40), gate(4, 60)], { tuning: { phases: { gates: { gain: 1.5 } } } })
  drive(run, 480)
  // 5 gives 7 and 4 gives 6, and the 2 taken is 2
  assert.equal(run.count, 12)
  assert.deepEqual(cuesOf(run).map((cue) => [cue.kind, cue.amount]), [['gate', 7], ['loss', 2], ['gate', 6]])
})

await test('a unit a gate adds is placed where it was gained, inside its lane', () => {
  // A wall runs through the gate's span, a unit left of the gate's middle
  const run = play([gate(40, 20, 1)], { strip: { length: 500, width: 8, walls: [{ s: [10, 30], x: 0 }] } })
  drive(run, 60, 0.25)
  while (run.count === 1) drive(run, 1, 0.25)
  const { units } = run.world
  assert.equal(units.count, 41)
  const across = new Set<number>()
  for (let row = 1; row < 41; row++) {
    assert.equal(units.s[row], 20, 'at the gate')
    assert.equal(units.lastS[row], 20, 'and drawn there, not sliding in from elsewhere')
    assert.equal(units.lastX[row], units.x[row])
    // The gate reaches from -0.5 to 2.5, and the lane it stands in from the wall at 0 to the edge at 4
    assert.ok(units.x[row] >= 0.2 - 1e-6 && units.x[row] <= 2.5 + 1e-6, `unit ${row} was added at ${units.x[row]}`)
    across.add(units.x[row])
  }
  assert.ok(across.size > 30, 'they are spread over the gate')
  // And they ease from there to their slots
  drive(run, 180, 0.25)
  assert.ok(units.s.subarray(0, 41).every((s) => Math.abs(s - run.world.centre.s) < 2))
})

await test('past the most that may be drawn, a gain is still the count\'s, and the units stand by rank', () => {
  const run = start([gate(900, 20)], { mass: 200, tuning: { capacity: { units: 300 } } })
  drive(run, 150)
  assert.equal(run.count, 1100)
  const { units } = run.world
  assert.ok(units.count <= 300)
  assert.equal(units.strength.subarray(0, units.count).reduce((worth, strength) => worth + strength, 0), 1100)
})
