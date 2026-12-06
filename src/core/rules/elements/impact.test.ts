import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import type { CueKind } from '../cues.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { impact } from './impact.ts'

// A level with nothing on it but what a test places, and a mass that all but stands still, so that where its
// units stand at a strike is where they stood the tick before
const level = (more: Partial<Play>): ReturnType<typeof levelWith> => levelWith({ gates: [], pickups: [], speed: 0.001, ...more })

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

function cuesOf(run: Run, ...only: CueKind[]): { kind: CueKind; s: number; x: number; amount: number; tick: number }[] {
  const all: { kind: CueKind; s: number; x: number; amount: number; tick: number }[] = []
  run.cues.read(0, (kind, s, x, amount, tick) => void (only.includes(kind) ? all.push({ kind, s, x, amount, tick }) : 0))
  return all
}

// The strength of the units that stand within a radius of a place
function within(run: Run, s: number, x: number, radius: number): number {
  const units = run.world.units
  let sum = 0
  for (let row = 0; row < units.count; row++) if ((units.s[row] - s) ** 2 + (units.x[row] - x) ** 2 <= radius * radius) sum += units.strength[row]
  return sum
}

await test('an impact is a ring, with its own numbers', () => {
  assert.equal(impact.footprint, 'ring')
  assert.deepEqual(tuning.kinds.elements.impact, { radius: 1.5, warn: 1.5, shown: 0.3 })
  assert.deepEqual(tuning.phases.elements, { drain: 1 })
})

await test('an impact is warned for at least its set time, from the tick its window opens', () => {
  for (const warn of [0.5, 1, 1.3, 2.05]) {
    const run = createRun(level({ hazards: [{ kind: 'impact', at: { s: 40, x: 0 }, warn, open: { from: 1, to: 20 } }] }), { seed: 1 })
    drive(run, 60 * 6)
    const [warned] = cuesOf(run, 'warn')
    const [struck] = cuesOf(run, 'strike')
    assert.ok(warned && struck, `warn ${warn}: it was warned of and struck`)
    // The window opens at the world's first second, which is the start of tick 60
    assert.equal(warned.tick, 60)
    const ticks = struck.tick - warned.tick
    assert.ok(ticks * tickLength >= warn - 1e-9, `warned for ${ticks} ticks against ${warn} seconds`)
    assert.ok(ticks * tickLength < warn + tickLength + 1e-9, `and struck within a tick of it, after ${ticks}`)
    assert.deepEqual([warned.s, warned.x, struck.s, struck.x], [40, 0, 40, 0])
    assert.equal(run.world.hazards[0].stage, 'done')
  }
})

await test('a strike takes exactly what stands in its ring: the units within it from the count, and the bodies within it whole', () => {
  const ring = { s: 2, x: 1.5 }
  const radius = 1.2
  const run = createRun(
    level({
      hazards: [{ kind: 'impact', at: ring, radius, warn: 1, open: { from: 0.5, to: 20 } }],
      cast: { post: { kind: 'hold', strength: 3 } },
      bodies: [
        // Two stand in the ring, and one just outside it
        { cast: 'post', s: 2, x: 1.5, width: 0.5, count: 2 },
        { cast: 'post', s: 2, x: -1.5, width: 0.5, count: 1 },
      ],
    }),
    { seed: 1, mass: 300 },
  )
  // Tick by tick up to the strike, with what stood in the ring before each tick
  let count = run.count
  let inRing = 0
  while (run.world.hazards[0].stage !== 'striking' && run.tick < 600) {
    count = run.count
    inRing = within(run, ring.s, ring.x, radius)
    drive(run, 1)
  }
  assert.equal(run.world.hazards[0].stage, 'striking')
  assert.ok(inRing > 0 && inRing < count, `${inRing} of the count stood in the ring`)
  const [warned] = cuesOf(run, 'warn')
  const [struck] = cuesOf(run, 'strike')
  assert.equal(struck.tick - warned.tick, 60)
  assert.equal(struck.amount, inRing)
  assert.equal(run.count, count - inRing)
  assert.deepEqual(cuesOf(run, 'loss').map((cue) => cue.amount), [inRing])
  // The two bodies in the ring are gone, and the one beside it stands
  assert.equal(run.world.bodies.count, 1)
  assert.equal(run.world.bodies.x[0] < 0, true)
  assert.deepEqual(cuesOf(run, 'kill').map((cue) => cue.amount), [3, 3])
  // It stands marked for its time, then is done
  drive(run, Math.ceil(0.3 / tickLength) + 1)
  assert.equal(run.world.hazards[0].stage, 'done')
})

await test('a shielded mass loses nothing to a strike, and the drain scales what it loses', () => {
  const ring = { s: 1, x: 0 }
  const make = (drain: number): Run =>
    createRun(level({ hazards: [{ kind: 'impact', at: ring, warn: 0.5, open: { from: 0.5, to: 9 } }], tuning: { phases: { elements: { drain } } } }), { seed: 1, mass: 300 })
  // Each driven tick by tick up to its strike, with what stood in the ring before the tick that struck
  const toStrike = (run: Run, before?: (run: Run) => void): number => {
    let inRing = 0
    while (run.world.hazards[0].stage !== 'striking' && run.tick < 600) {
      inRing = within(run, ring.s, ring.x, 1.5)
      if (run.world.hazards[0].stage === 'warning' && run.world.time - run.world.hazards[0].state[0] > 0.45) before?.(run)
      drive(run, 1)
    }
    return inRing
  }
  const plain = make(1)
  const half = make(0.5)
  const inPlain = toStrike(plain)
  const inHalf = toStrike(half)
  assert.ok(inPlain > 0)
  assert.equal(cuesOf(plain, 'strike')[0].amount, inPlain)
  assert.equal(cuesOf(half, 'strike')[0].amount, inHalf / 2)

  const shielded = make(1)
  toStrike(shielded, (run) => void (run.world.shield = 1))
  assert.equal(cuesOf(shielded, 'strike')[0].amount, 0)
  assert.equal(shielded.count, 300)
})

await test('an impact that comes again warns anew every so often; one with no place lands where the mass will be', () => {
  const again = createRun(level({ hazards: [{ kind: 'impact', at: { s: 30, x: 0 }, warn: 0.5, every: 1, open: { from: 0, to: 4 } }] }), { seed: 1 })
  drive(again, 60 * 5)
  const warns = cuesOf(again, 'warn').map((cue) => cue.tick)
  // Warned at 0, struck at 30, shown until 48, waits a second: warned again at 108, and so on until its window shuts
  assert.deepEqual(warns, [0, 108, 216])
  // The last, warned of within its window, strikes after the window has shut, and then waits, its ring gone
  assert.deepEqual(cuesOf(again, 'strike').map((cue) => cue.tick), [30, 138, 246])
  assert.equal(again.world.hazards[0].stage, 'waiting')

  // Aimed: it lands where the centre will stand at the strike, ahead along the course, and it does
  const run = createRun(levelWith({ gates: [], pickups: [], hazards: [{ kind: 'impact', warn: 1, open: { from: 1, to: 9 } }] }), { seed: 1 })
  drive(run, 60 * 3)
  const [warned] = cuesOf(run, 'warn')
  const [struck] = cuesOf(run, 'strike')
  assert.ok(Math.abs(warned.s - (10 + 10)) < 0.2, `aimed at ${warned.s}`)
  assert.equal(struck.s, warned.s)
  assert.equal(struck.amount, 1, 'and takes the one unit there is')
})

await test("an impact's faults are found in its data", () => {
  const faults = (hazard: object): readonly string[] => validateLevel(level({ hazards: [{ kind: 'impact', ...hazard }] }))
  assert.deepEqual(faults({}), [])
  assert.match(faults({ radius: 0 }).join(), /radius, 0, is not above 0/)
  assert.match(faults({ warn: -1 }).join(), /warning, -1 seconds/)
  assert.match(faults({ every: 0 }).join(), /every 0 seconds/)
  assert.match(faults({ at: { s: 20, x: 9 } }).join(), /off the strip/)
})
