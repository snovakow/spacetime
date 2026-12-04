import assert from 'node:assert/strict'
import test from 'node:test'
import { createCues } from './cues.ts'
import type { GateKind } from './gates/gate.ts'
import { numbersFor, stub, stubPhase } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import type { Phase, StepContext } from './step.ts'
import { phases, phaseTable, step } from './step.ts'
import { gatherTuning, mergeTuning } from './tuning.ts'
import type { World } from './world.ts'
import { createWorld, spawn } from './world.ts'

const names = ['steer', 'journeyRules', 'advance', 'walls', 'form', 'verb', 'bodies', 'elements', 'contact', 'blockers', 'gates', 'pickups', 'setPieces', 'boss', 'finish']

// A level that names no kind, so it stays a level however the registry's kinds are built
const level: BuiltLevel = {
  id: 'trial',
  name: 'Trial',
  play: { speed: 10, strip: { length: 100, width: 8, walls: [{ s: [20, 40], x: 0 }] }, stars: [20, 50], gates: [] },
}

function start(): { world: World; context: StepContext } {
  const naming = { kinds, name: (_id: string, own: string) => own }
  const world = createWorld(level, mergeTuning(), naming)
  spawn(world.bodies, 50, 1, 3)
  const context: StepContext = {
    ...naming,
    level,
    tuning: mergeTuning(),
    rules: [],
    random: { next: () => 0.5, between: (low, high) => (low + high) / 2, whole: () => 0 },
    cues: createCues(world),
    intent: { steer: 0, pace: 0 },
    dt: 1 / 60,
  }
  return { world, context }
}

await test('the step holds its fifteen phases, in their order', () => {
  assert.deepEqual(Object.keys(phaseTable), names)
  assert.equal(phases.length, 15)
  const table: Record<string, Phase> = phaseTable
  names.forEach((name, place) => assert.equal(phases[place], table[name], name))
})

await test('a step runs each phase of its list once, in order, and then counts the tick', () => {
  const { world, context } = start()
  const ran: string[] = []
  const list = names.map((name): Phase => ({ tuning: {}, run: (during) => ran.push(`${name} at ${during.tick}`) }))
  step(world, context, list)
  assert.deepEqual(ran, names.map((name) => `${name} at 0`))
  assert.equal(world.tick, 1)
  assert.equal(world.time, 1 / 60)
  step(world, context, list)
  assert.equal(ran.length, 30)
  assert.equal(ran[29], 'finish at 1')
  assert.equal(world.tick, 2)
})

await test('a stub phase changes nothing', () => {
  const { world, context } = start()
  const before = structuredClone(world)
  stubPhase.run(world, context)
  assert.deepEqual(world, before)
  assert.deepEqual(stubPhase.tuning, {})
})

await test('a step of stub phases moves nothing, and counts one tick', () => {
  const { world, context } = start()
  const before = structuredClone(world)
  step(world, context, names.map(() => stubPhase))
  assert.deepEqual(world, { ...before, tick: 1, time: 1 / 60 })
})

await test('a step keeps where everything stood a tick ago', () => {
  const { world, context } = start()
  const mover: Phase = {
    tuning: {},
    run(during) {
      during.centre.s += 2
      during.centre.x -= 1
      during.units.s[0] += 2
      during.bodies.x[0] += 0.5
    },
  }
  step(world, context, [mover])
  step(world, context, [mover])
  assert.deepEqual(world.centre, { s: 4, x: -2, lastS: 2, lastX: -1 })
  assert.deepEqual([world.units.s[0], world.units.lastS[0]], [4, 2])
  assert.deepEqual([world.bodies.x[0], world.bodies.lastX[0]], [2, 1.5])
})

await test('a cue queued in a step carries the tick the step began at', () => {
  const { world, context } = start()
  const log = createCues(world)
  const crier: Phase = { tuning: {}, run: (during) => log.cue('gate', during.centre.s, 0, 1) }
  step(world, context, [crier])
  step(world, context, [crier])
  const ticks: number[] = []
  log.read(0, (_kind, _s, _x, _amount, tick) => ticks.push(tick))
  assert.deepEqual(ticks, [0, 1])
})

await test('a phase finds a kind, and its numbers as the run holds them, by the id a level over any tables names', () => {
  // A gate kind of the test's own, under an id the registry does not hold, in a level that names it
  const plus: GateKind<unknown, { gain: number }> = { built: true, tuning: { gain: 3 }, apply: (count, _spec, numbers) => count + numbers.gain, label: () => '' }
  const tables: Kinds = { ...kinds, gates: { plus, hollow: stub } }
  const own: BuiltLevel<Specs> = {
    id: 'trial',
    name: 'Trial',
    play: { ...level.play, gates: [{ kind: 'plus', s: 40, x: 0, width: 4 }, { kind: 'hollow', s: 60, x: 0, width: 4 }] },
  }
  const taking: Phase = {
    tuning: {},
    run(world, context) {
      for (const gate of context.level.play.gates) {
        const kind = context.kinds.gates[gate.kind]
        if (kind.built) world.count = kind.apply(world.count, gate, numbersFor(context.tuning, 'gates', gate.kind))
      }
    },
  }
  const { world, context } = start()
  step(world, { ...context, kinds: tables, level: own, tuning: mergeTuning(gatherTuning(tables)) }, [taking])
  assert.equal(world.count, 4)
  step(world, { ...context, kinds: tables, level: own, tuning: mergeTuning(gatherTuning(tables), { maxSteps: 2 }, gatherTuning({ ...tables, gates: { plus: { ...plus, tuning: { gain: 10 } } } })) }, [taking])
  assert.equal(world.count, 14)
})
