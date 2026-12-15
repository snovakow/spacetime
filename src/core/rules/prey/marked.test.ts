import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import type { Play } from '../level.ts'
import { validateLevel } from '../level.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { marked } from './marked.ts'

// Three groups of bodies well down the strip, where a mass that all but stands still never comes to them
const groups: NonNullable<Play['bodies']> = [
  { cast: 'germ', s: 100, x: -2, width: 1, count: 4 },
  { cast: 'germ', s: 100, x: 0, width: 1, count: 3 },
  { cast: 'colony', s: 100, x: 2, width: 0.1, count: 1 },
]

function start(given: readonly { group: number; open?: { from: number; to: number } }[]): Run {
  return createRun(
    levelWith({
      gates: [],
      pickups: [],
      speed: 0.001,
      verb: { kind: 'engulf' },
      prey: { kind: 'marked', marks: given },
      cast: { germ: { kind: 'hold', strength: 1 }, colony: { kind: 'multiply', strength: 1, every: 1, most: 8 } },
      bodies: groups,
    }),
    { seed: 1 },
  )
}

const drive = (run: Run, ticks: number): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
}

// How many bodies of each group stand marked, and how many unmarked
function standing(run: Run): [marked: number, unmarked: number][] {
  const each: [number, number][] = groups.map(() => [0, 0])
  const bodies = run.world.bodies
  for (let row = 0; row < bodies.count; row++) each[bodies.group[row]][marked.isPrey(run.world, row, { marks: [] }) ? 0 : 1] += 1
  return each
}

await test('the rule has no numbers of its own', () => {
  assert.deepEqual(marked.tuning, {})
  assert.deepEqual(tuning.kinds.prey.marked, {})
})

await test('a body is a threat until it is marked: a group no mark names is never prey, and one named with no window is prey from the first tick', () => {
  const run = start([{ group: 1 }])
  assert.deepEqual(standing(run), [[0, 4], [0, 3], [0, 1]], 'before the first tick nothing is marked')
  drive(run, 1)
  assert.deepEqual(standing(run), [[0, 4], [3, 0], [0, 1]])
  drive(run, 30)
  assert.deepEqual(standing(run), [[0, 4], [3, 0], [0, 1]])
})

await test("the level's data says when: a mark stands on every body of its group while its window is open, and on none outside it", () => {
  const run = start([{ group: 0, open: { from: 0.75, to: 1 } }, { group: 1, open: { from: 1, to: 60 } }])
  const seen: string[] = []
  for (let tick = 0; tick < 90; tick++) {
    drive(run, 1)
    const [first, second] = standing(run)
    const now = `${first[0]}/${first[1]} ${second[0]}/${second[1]}`
    if (seen.at(-1)?.slice(seen.at(-1)?.indexOf(':') ?? 0) !== `: ${now}`) seen.push(`${tick}: ${now}`)
  }
  // Tick 45 begins at three quarters of a second and tick 60 at one, where the first mark goes as the second comes
  assert.deepEqual(seen, ['0: 0/4 0/3', '45: 4/0 0/3', '60: 0/4 3/0'])
})

await test('the young of a marked body are marked from the tick they are born, and lose the mark with their colony', () => {
  const run = start([{ group: 2, open: { from: 0, to: 2.5 } }])
  drive(run, 61)
  assert.deepEqual(standing(run)[2], [2, 0], 'doubled once, and both marked')
  drive(run, 60)
  assert.deepEqual(standing(run)[2], [4, 0])
  drive(run, 60)
  assert.deepEqual(standing(run)[2], [0, 8], 'the window shut, and the whole colony is a threat')
})

await test('validation refuses a mark on a group the level does not hold, and a window that cannot open', () => {
  const faults = (given: readonly { group: number; open?: { from: number; to: number } }[]): readonly string[] =>
    validateLevel(levelWith({ verb: { kind: 'engulf' }, prey: { kind: 'marked', marks: given }, cast: { germ: { kind: 'hold', strength: 1 } }, bodies: [{ cast: 'germ', s: 100, x: 0, width: 1, count: 1 }] }))
  assert.deepEqual(faults([{ group: 0 }, { group: 0, open: { from: 3, to: 9 } }]), [])
  assert.deepEqual(faults([{ group: 1 }]), ['Mark 0 names group of bodies 1, which the level does not hold.'])
  assert.deepEqual(faults([{ group: 0.5 }]), ['Mark 0 names group of bodies 0.5, which the level does not hold.'])
  assert.deepEqual(faults([{ group: 0, open: { from: 5, to: 5 } }]), ['Mark 0 has a window that shuts at 5, no later than it opens.'])
})
