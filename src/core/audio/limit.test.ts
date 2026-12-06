import assert from 'node:assert/strict'
import test from 'node:test'
import { cueKinds } from '../rules/cues.ts'
import { createLimit, limitNumbers } from './limit.ts'

await test('the limit holds twelve sounds at once, and a twentieth of a second between two of a kind', () => {
  assert.deepEqual(limitNumbers, { voices: 12, gap: 0.05 })
})

await test('no more sounds start than the cap allows, until one of them has ended', () => {
  const limit = createLimit()
  // Twelve kinds at once, each lasting a second, one a hundredth after another
  for (let kind = 0; kind < 12; kind++) {
    const now = kind / 100
    assert.equal(limit.admits(cueKinds[kind], now), true)
    limit.started(cueKinds[kind], now, 1)
  }
  assert.equal(limit.sounding(0.2), 12)
  // A thirteenth kind is refused while all twelve sound, and so is every other
  for (const kind of cueKinds) assert.equal(limit.admits(kind, 0.2), false)
  assert.equal(limit.admits(cueKinds[12], 0.999), false)
  // Once the first has ended, one more starts, and the cap is full again
  assert.equal(limit.admits(cueKinds[12], 1), true)
  limit.started(cueKinds[12], 1, 1)
  assert.equal(limit.sounding(1), 12)
  assert.equal(limit.admits(cueKinds[13], 1.005), false)
  assert.equal(limit.admits(cueKinds[13], 1.01), true)
  // Long after, none sound
  assert.equal(limit.sounding(5), 0)
})

await test("each kind of cue is throttled on its own, whatever the others do", () => {
  const limit = createLimit()
  assert.equal(limit.admits('shot', 10), true)
  limit.started('shot', 10, 0.01)
  // Within the gap another shot is refused, though the first has ended and voices are free
  assert.equal(limit.sounding(10.02), 0)
  assert.equal(limit.admits('shot', 10.02), false)
  assert.equal(limit.admits('shot', 10.0499), false)
  // A gate, a hit and a loss are not held back by the shot
  for (const kind of ['gate', 'hit', 'loss'] as const) {
    assert.equal(limit.admits(kind, 10.01), true)
    limit.started(kind, 10.01, 0.01)
  }
  // At the gap's end a shot starts again
  assert.equal(limit.admits('shot', 10.05), true)
  // A volley of a hundred shots over a second, one every hundredth, sounds one in five
  const volley = createLimit()
  let heard = 0
  for (let shot = 0; shot < 100; shot++) {
    const now = 20 + shot / 100
    if (volley.admits('shot', now)) {
      volley.started('shot', now, 0.02)
      heard += 1
    }
  }
  assert.equal(heard, 20)
})

await test('a cap set lower is held as well, and a cap of none lets nothing through', () => {
  const limit = createLimit({ voices: 2, gap: 0 })
  limit.started('gate', 0, 1)
  limit.started('gate', 0, 1)
  assert.equal(limit.admits('pickup', 0.5), false)
  assert.equal(createLimit({ voices: 0, gap: 0 }).admits('gate', 0), false)
})
