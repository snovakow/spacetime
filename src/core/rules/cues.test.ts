import assert from 'node:assert/strict'
import test from 'node:test'
import type { CueKind } from './cues.ts'
import { createCues, cueKinds } from './cues.ts'

type Read = readonly [kind: CueKind, s: number, x: number, amount: number, tick: number]

function readFrom(log: ReturnType<typeof createCues>, from: number): { cues: Read[]; next: number } {
  const cues: Read[] = []
  const next = log.read(from, (kind, s, x, amount, tick) => cues.push([kind, s, x, amount, tick]))
  return { cues, next }
}

await test('the list holds sixteen kinds of cue, each once', () => {
  assert.equal(cueKinds.length, 16)
  assert.equal(new Set(cueKinds).size, 16)
})

await test('a cue is read as it was queued, with the tick it was queued in', () => {
  const clock = { tick: 7 }
  const log = createCues(clock)
  log.cue('gate', 12.5, -2, 10)
  clock.tick = 9
  log.cue('loss', 40, 1.5, 3)
  assert.deepEqual(readFrom(log, 0), { cues: [['gate', 12.5, -2, 10, 7], ['loss', 40, 1.5, 3, 9]], next: 2 })
  assert.equal(log.head, 2)
})

await test('every kind of cue comes back as itself', () => {
  const log = createCues({ tick: 0 })
  for (const kind of cueKinds) log.cue(kind, 0, 0, 0)
  assert.deepEqual(readFrom(log, 0).cues.map(([kind]) => kind), [...cueKinds])
})

await test('the log is a ring: a reader further behind than its length misses the oldest', () => {
  const log = createCues({ tick: 0 }, 4)
  for (let cue = 0; cue < 6; cue++) log.cue('pickup', cue, 0, 1)
  assert.equal(log.size, 4)
  assert.equal(log.head, 6)
  const { cues, next } = readFrom(log, 0)
  assert.deepEqual(cues.map(([, s]) => s), [2, 3, 4, 5])
  assert.equal(next, 6)
})

await test('two cursors read on independently', () => {
  const log = createCues({ tick: 0 }, 8)
  log.cue('shot', 1, 0, 0)
  log.cue('hit', 2, 0, 0)
  const sound = readFrom(log, 0)
  assert.deepEqual(sound.cues.map(([kind]) => kind), ['shot', 'hit'])
  log.cue('kill', 3, 0, 0)
  const sparks = readFrom(log, 0)
  assert.deepEqual(sparks.cues.map(([kind]) => kind), ['shot', 'hit', 'kill'])
  log.cue('star', 4, 0, 0)
  assert.deepEqual(readFrom(log, sound.next).cues.map(([kind]) => kind), ['kill', 'star'])
  assert.deepEqual(readFrom(log, sparks.next).cues.map(([kind]) => kind), ['star'])
  assert.deepEqual(readFrom(log, log.head), { cues: [], next: 4 })
})
