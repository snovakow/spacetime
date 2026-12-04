import assert from 'node:assert/strict'
import test from 'node:test'
import { stub } from './kind.ts'
import type { Naming } from './kind.ts'
import type { BuiltLevel, Specs } from './level.ts'
import type { Kinds } from './registry.ts'
import { kinds } from './registry.ts'
import { mergeTuning, tuning } from './tuning.ts'
import { createCrowd, createWorld, hazardAt, longAgo, noGroup, remove, spawn } from './world.ts'

// The registry's tables, with a gate kind and an element of the test's own in them
const tables: Kinds = {
  ...kinds,
  gates: { plus: { built: true, tuning: {}, apply: (count) => count + 1, label: (_spec, naming) => naming.name('plus', 'Plus') }, hollow: stub },
  elements: { patch: { built: true, tuning: {}, footprint: 'area', step() {} } },
}

const naming: Naming = { kinds: tables, name: (id, own) => (id === 'plus' ? 'More' : own) }

const level: BuiltLevel<Specs> = {
  id: 'trial',
  name: 'Trial',
  play: {
    speed: 10,
    strip: { length: 200, width: 8, walls: [{ s: [50, 80], x: 0, open: { from: 0, to: 9 } }, { s: [90, 99], x: 1 }] },
    turn: { at: 180, to: 0, frees: { gates: [2] } },
    stars: [20, 50],
    gates: [{ kind: 'plus', s: 40, x: -2, width: 3 }, { kind: 'plus', s: 120, x: 2, width: 3 }, { kind: 'hollow', s: 160, x: 0, width: 3 }],
    pickups: [{ s: [10, 30], x: 2, every: 5, value: 1 }, { s: [10, 30], x: -2, every: 5, value: 1, type: 2 }],
    cast: { sentry: { kind: 'hold', strength: 2 } },
    bodies: [{ cast: 'sentry', s: 150, x: 0, width: 6, count: 12 }, { cast: 'sentry', s: 170, x: 0, width: 6, count: 4 }],
    blockers: [{ count: 10, s: 100, x: 1, width: 4, frees: { gates: [1] } }],
    hazards: [{ kind: 'patch' }, { kind: 'patch', open: { from: 2, to: 6 } }],
    setPieces: [{ kind: 'fall', id: 'tree' }],
    bosses: [
      { s: 150, x: 0, health: 40, toll: 5, attacks: [{ kind: 'patch', open: { from: 1, to: 2 } }] },
      { s: 190, x: 0, health: 60, toll: 5, attacks: [{ kind: 'patch' }, { kind: 'patch', open: { from: 3, to: 4 } }] },
    ],
  },
}

await test('a crowd is made to hold its capacity, and starts empty', () => {
  const crowd = createCrowd(6)
  assert.equal(crowd.capacity, 6)
  assert.equal(crowd.count, 0)
  assert.equal(crowd.spawned, 0)
  for (const rows of [crowd.s, crowd.x, crowd.lastS, crowd.lastX, crowd.phase, crowd.strength, crowd.type, crowd.group]) assert.equal(rows.length, 6)
  assert.equal(crowd.state.length, 24)
  assert.deepEqual([...crowd.group], Array.from({ length: 6 }, () => noGroup))
})

await test('a row is added where it was gained, and a full crowd takes no more', () => {
  const crowd = createCrowd(2)
  crowd.state.fill(9)
  assert.equal(spawn(crowd, 12, -1.5), 0)
  assert.equal(spawn(crowd, 30, 2, 5, 3, 1), 1)
  assert.equal(spawn(crowd, 40, 0), -1)
  assert.equal(crowd.count, 2)
  assert.equal(crowd.spawned, 2)
  assert.ok(crowd.phase[0] !== crowd.phase[1] && crowd.phase.every((phase) => phase >= 0 && phase < 1), 'two rows spawned in turn share a phase, or one lies outside its cycle')
  assert.deepEqual([...crowd.s], [12, 30])
  assert.deepEqual([...crowd.lastS], [12, 30])
  assert.deepEqual([...crowd.x], [-1.5, 2])
  assert.deepEqual([...crowd.lastX], [-1.5, 2])
  assert.deepEqual([...crowd.strength], [1, 5])
  assert.deepEqual([...crowd.type], [0, 3])
  assert.deepEqual([...crowd.group], [noGroup, 1])
  assert.deepEqual([...crowd.state], [0, 0, 0, longAgo, 0, 0, 0, longAgo])
})

await test('a row is removed by moving the last into its place', () => {
  const crowd = createCrowd(4)
  for (let row = 0; row < 4; row++) {
    spawn(crowd, row * 10, row, row + 1, row, row)
    crowd.lastS[row] = row * 10 - 1
    crowd.state.set([row, row + 0.5, row + 0.25, row * 100], row * 4)
  }
  const phases = [...crowd.phase]
  remove(crowd, 1)
  assert.equal(crowd.count, 3)
  assert.deepEqual([...crowd.s.subarray(0, 3)], [0, 30, 20])
  assert.deepEqual([...crowd.lastS.subarray(0, 3)], [-1, 29, 19])
  assert.deepEqual([...crowd.phase.subarray(0, 3)], [phases[0], phases[3], phases[2]])
  assert.deepEqual([...crowd.x.subarray(0, 3)], [0, 3, 2])
  assert.deepEqual([...crowd.strength.subarray(0, 3)], [1, 4, 3])
  assert.deepEqual([...crowd.type.subarray(0, 3)], [0, 3, 2])
  assert.deepEqual([...crowd.group.subarray(0, 3)], [0, 3, 2])
  assert.deepEqual([...crowd.state.subarray(4, 8)], [3, 3.5, 3.25, 300])
  remove(crowd, 2)
  assert.equal(crowd.count, 2)
  assert.deepEqual([...crowd.s.subarray(0, 2)], [0, 30])
})

await test('a world starts with one unit at the near end, and every number neutral', () => {
  const world = createWorld(level, mergeTuning({ capacity: { units: 8, bodies: 16, shots: 4, pickups: 2 } }), naming)
  assert.deepEqual(
    [world.tick, world.time, world.count, world.pace, world.paceRange, world.spread, world.shield, world.sight, world.flow, world.meeting, world.heading, world.turned, world.boss],
    [0, 0, 1, 1, null, 1, 0, Infinity, 1, false, 1, -1, null],
  )
  assert.deepEqual(world.centre, { s: 0, x: 0, lastS: 0, lastX: 0 })
  assert.deepEqual([world.units.capacity, world.bodies.capacity, world.shots.capacity, world.pickups.capacity], [8, 16, 4, 2])
  assert.deepEqual([world.units.count, world.bodies.count, world.shots.count, world.pickups.count], [1, 0, 0, 0])
  assert.deepEqual([world.units.s[0], world.units.x[0], world.units.strength[0]], [0, 0, 1])
  assert.equal(createWorld(level, tuning, naming).bodies.capacity, tuning.capacity.bodies)
})

await test("a world's lists are laid from the level's data", () => {
  const world = createWorld(level, tuning, naming)
  assert.deepEqual(world.walls.map((wall) => [wall.open, wall.since]), [[true, longAgo], [false, longAgo]])
  assert.deepEqual(world.gates.map((gate) => [gate.label, gate.taken, gate.sealed, gate.s, gate.x]), [
    ['More', false, false, 40, -2],
    ['More', false, true, 120, 2],
    ['', false, true, 160, 0],
  ])
  assert.deepEqual(world.blockers.map((blocker) => [blocker.count, blocker.s, blocker.x, blocker.width, blocker.broken]), [[10, 100, 1, 4, false]])
  assert.equal(world.hazards.length, 5)
  assert.ok(world.hazards.every((hazard) => hazard.stage === 'waiting' && hazard.since === longAgo))
  assert.deepEqual(world.setPieces.map((piece) => [piece.stage, piece.left]), [['armed', 1]])
  assert.equal(world.groups.length, 6)
  assert.equal(world.gathered.length, 3)
  for (const list of [world.walls, world.gates, world.blockers, world.hazards, world.setPieces]) {
    for (const thing of list) assert.deepEqual([...thing.state], [0, 0, 0, 0])
  }
  assert.notEqual(world.gates[0].state, world.gates[1].state)
})

await test("the world's hazards are the level's own, then each boss's attacks in order", () => {
  const play = level.play
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((place) => hazardAt(play, place)), [
    { kind: 'patch' },
    { kind: 'patch', open: { from: 2, to: 6 } },
    { kind: 'patch', open: { from: 1, to: 2 } },
    { kind: 'patch' },
    { kind: 'patch', open: { from: 3, to: 4 } },
    undefined,
  ])
})
