import assert from 'node:assert/strict'
import test from 'node:test'
import type { Behaviour } from '../behaviours/behaviour.ts'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Cast, Play, Specs } from '../level.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import type { Verb } from '../verbs/verb.ts'
import { verb } from './verb.ts'

// A verb made here, so that the phase is tested on its own and stays so however the registry's kinds are built.
// It notes each time it is asked to act: with what data, with which of its numbers, and how the world stood
const asked: string[] = []
const probe: Verb<{ readonly word: string }, { times: number }> = {
  built: true,
  tuning: { times: 1 },
  act(world, spec, numbers) {
    const walker = world.bodies.count > 0 ? ` walker ${world.bodies.s[0] === world.bodies.lastS[0] ? 'still' : 'moved'}` : ''
    asked.push(`${spec.word} ${numbers.times} at ${world.tick}, centre ${world.centre.s > world.centre.lastS ? 'moved' : 'still'}${walker}`)
  },
}
// A verb with nothing to do by itself: a touch is all it answers
const idle: Verb = { built: true, tuning: {}, touch() {} }
const walk: Behaviour<{ readonly speed: number }> = { built: true, tuning: {}, move: (world, body, spec, _numbers, context) => void (world.bodies.s[body] -= spec.speed * context.dt) }
const tables: Kinds = { ...kinds, verbs: { probe, idle }, behaviours: { walk } }

const probing = (word: string): Specs['verb'] => ({ kind: 'probe', ...{ word } })

function start(more: Partial<Play<Specs>>, table: Kinds = tables): Run {
  asked.length = 0
  return createRun(levelWith({ gates: [], pickups: [], ...more }), { seed: 1, kinds: table })
}

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

await test("the phase's one number is the reach, and it is neutral", () => {
  assert.deepEqual(verb.tuning, { reach: 1 })
  assert.deepEqual(tuning.phases.verb, { reach: 1 })
})

await test("the level's verb acts once a tick, with the level's data and its own numbers as the run holds them", () => {
  const run = start({ verb: probing('hello') })
  drive(run, 3)
  assert.deepEqual(asked, ['hello 1 at 0, centre moved', 'hello 1 at 1, centre moved', 'hello 1 at 2, centre moved'])
  // A number of the verb's own, changed for the run, is the one it is handed
  const more = start({ verb: probing('again') }, { ...tables, verbs: { probe: { ...probe, tuning: { times: 4 } }, idle } })
  drive(more, 1)
  assert.deepEqual(asked, ['again 4 at 0, centre moved'])
})

await test('it acts once the mass has advanced, and before the bodies move', () => {
  const walker: Cast<Specs> = { kind: 'walk', strength: 1, ...{ speed: 3 } }
  const run = start({ verb: probing('look'), cast: { walker }, bodies: [{ cast: 'walker', s: 200, x: 0, width: 0.1, count: 1 }] })
  drive(run, 2)
  assert.deepEqual(asked, ['look 1 at 0, centre moved walker still', 'look 1 at 1, centre moved walker still'])
  assert.ok(run.world.bodies.s[0] < 200, 'though the walker does walk, after it')
})

await test('a level with no verb, or with one that does nothing by itself, plays on', () => {
  const none = start({})
  drive(none, 60)
  assert.equal(none.tick, 60)
  const quiet = start({ verb: { kind: 'idle' } })
  drive(quiet, 60)
  assert.equal(quiet.tick, 60)
  assert.deepEqual(asked, [])
})
