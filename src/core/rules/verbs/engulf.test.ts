import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run, RunOptions } from '../run.ts'
import { createRun, playThrough } from '../run.ts'
import { tuning } from '../tuning.ts'
import { engulf } from './engulf.ts'

type Cue = { kind: CueKind; s: number; x: number; amount: number; tick: number }

// A level with nothing on it but bodies that hold, which the mass comes to a second in: one of three on the
// middle line unless a test lays others, the first group marked from the start unless a test says otherwise
function start(more: Partial<Play> = {}, options: Partial<RunOptions> = {}): Run {
  return createRun(
    levelWith({
      gates: [],
      pickups: [],
      verb: { kind: 'engulf' },
      prey: { kind: 'marked', marks: [{ group: 0 }] },
      cast: { germ: { kind: 'hold', strength: 3 } },
      bodies: [{ cast: 'germ', s: 10, x: 0, width: 0.1, count: 1 }],
      ...more,
    }),
    { seed: 1, ...options },
  )
}

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

function cuesOf(run: Run, ...only: CueKind[]): Cue[] {
  const all: Cue[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => void (only.includes(kind) ? all.push({ kind, s, x, amount, tick }) : 0))
  return all
}

await test("the verb's numbers are its own, and the tuning gathers them", () => {
  assert.deepEqual(engulf.tuning, { gain: 1 })
  assert.deepEqual(tuning.kinds.verbs.engulf, engulf.tuning)
})

await test('prey adds: a body that is marked is taken in whole, and the count rises by its strength', () => {
  const run = start()
  drive(run, 90)
  assert.equal(run.count, 4)
  assert.equal(run.world.bodies.count, 0)
  assert.equal(run.world.units.count, 4)
  // The body is gone by one cue, the gain is said by another, and nothing was lost
  const cues = cuesOf(run, 'kill', 'pickup', 'loss', 'hit')
  assert.deepEqual(cues.map((cue) => [cue.kind, cue.amount]), [['kill', 3], ['pickup', 3]])
  assert.ok(cues.every((cue) => cue.s === 10 && cue.x === 0 && cue.tick === cues[0].tick))
})

await test('the units a body adds start where it stood, so the mass swells from what fed it', () => {
  const run = start({ bodies: [{ cast: 'germ', s: 10, x: 1.5, width: 0.1, count: 1 }] })
  // Steered across to it, and stopped on the tick it is taken
  while (run.count === 1 && run.tick < 200) drive(run, 1, 1.5 / 4)
  assert.equal(run.count, 4)
  const units = run.world.units
  assert.equal(units.count, 4)
  for (let row = 1; row < 4; row++) assert.deepEqual([units.s[row], units.x[row]], [10, 1.5])
})

await test('a threat costs: a body that is not marked trades one for one, and a mass that cannot pay is lost', () => {
  // No mark names the group, so its body is a threat: five pay three for it
  const paid = start({ prey: { kind: 'marked', marks: [] } }, { mass: 5 })
  drive(paid, 90)
  assert.equal(paid.count, 2)
  assert.equal(paid.world.bodies.count, 0)
  assert.deepEqual(cuesOf(paid, 'kill', 'pickup', 'loss').map((cue) => [cue.kind, cue.amount]), [['kill', 3], ['loss', 3]])

  // Two cannot: the mass is gone, and what is left of the body stands
  const lost = start({ prey: { kind: 'marked', marks: [] } }, { mass: 2 })
  drive(lost, 90)
  assert.equal(lost.count, 0)
  assert.equal(lost.result?.finished, false)
  assert.equal(lost.world.bodies.count, 1)
  assert.equal(lost.world.bodies.strength[0], 1)
})

await test('a mark turns the one into the other: the same body is prey once its mark has come, and a threat before it and after', () => {
  // The mass comes to the body a second in
  const meets = (open: { from: number; to: number }): number => {
    const run = start({ prey: { kind: 'marked', marks: [{ group: 0, open }] } }, { mass: 5 })
    drive(run, 90)
    return run.count
  }
  assert.equal(meets({ from: 0.5, to: 60 }), 8, 'marked before the mass comes: prey')
  assert.equal(meets({ from: 2, to: 60 }), 2, 'not yet marked: a threat')
  assert.equal(meets({ from: 0, to: 0.5 }), 2, 'its mark gone again: a threat')
})

await test('with prey beside a threat, each body is taken for what it is', () => {
  const run = start(
    {
      prey: { kind: 'marked', marks: [{ group: 1 }] },
      bodies: [
        { cast: 'germ', s: 10, x: -0.3, width: 0.1, count: 1 },
        { cast: 'germ', s: 10, x: 0.3, width: 0.1, count: 1 },
      ],
    },
    { mass: 10 },
  )
  drive(run, 90)
  assert.equal(run.count, 10 + 3 - 3)
  assert.deepEqual(cuesOf(run, 'pickup').map((cue) => [cue.amount, cue.x]), [[3, Math.fround(0.3)]])
  assert.deepEqual(cuesOf(run, 'loss').map((cue) => cue.amount), [3])
})

await test('a gain that is no whole number is neither dropped nor rounded up', () => {
  const half = { tuning: { kinds: { verbs: { engulf: { gain: 0.5 } } } } }
  const run = start({ ...half, bodies: [{ cast: 'germ', s: 10, x: 0, width: 0.1, count: 1 }, { cast: 'germ', s: 20, x: 0, width: 0.1, count: 1 }], prey: { kind: 'marked', marks: [{ group: 0 }, { group: 1 }] } })
  drive(run, 90)
  assert.equal(run.count, 2, 'one and a half, of which one is counted')
  drive(run, 60)
  assert.equal(run.count, 4, 'and the half is counted with the next')
  assert.deepEqual(cuesOf(run, 'pickup').map((cue) => cue.amount), [1, 2])
})

await test('the pilot makes for prey and away from a threat, and a pilot that seeks the worst does the other', () => {
  const level = levelWith({
    gates: [],
    pickups: [],
    verb: { kind: 'engulf' },
    prey: { kind: 'marked', marks: [{ group: 0 }] },
    cast: { germ: { kind: 'hold', strength: 3 } },
    bodies: [
      { cast: 'germ', s: 40, x: 2, width: 0.1, count: 1 },
      { cast: 'germ', s: 40, x: -2, width: 0.1, count: 1 },
    ],
  })
  assert.equal(playThrough(level, { seed: 1, pilot: true }).count, 4)
  assert.equal(playThrough(level, { seed: 1, pilot: false }).count, 1)
  assert.equal(playThrough(level, { seed: 1, pilot: 'worst' }).finished, false)
})

await test('the mass pays its way through a blocker it comes to, as far as it can', () => {
  const run = start({ bodies: [], cast: {}, prey: { kind: 'marked', marks: [] }, blockers: [{ count: 4, s: 10, x: 0, width: 2 }] }, { mass: 10 })
  drive(run, 90)
  assert.equal(run.count, 6)
  assert.equal(run.world.blockers[0].broken, true)
})

await test('validation refuses a level that plays by engulf and names no prey rule', () => {
  assert.deepEqual(validateLevel(levelWith({ verb: { kind: 'engulf' } })), ['The level plays by engulf and names no prey rule, so nothing is prey.'])
  assert.deepEqual(validateLevel(levelWith({ verb: { kind: 'engulf' }, prey: { kind: 'marked', marks: [] } })), [])
})
