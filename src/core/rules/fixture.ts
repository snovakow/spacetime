import type { DeepPartial } from './kind.ts'
import type { BuiltLevel, Play, Specs } from './level.ts'
import type { Tuning } from './tuning.ts'

// The core's own small level, for the core's tests and for the pages that prove the core with no game. It is
// fifty seconds of open strip with every kind of gate and two streams of pickups, and it is laid out so that
// each way of playing it ends differently:
//
//   steered well   +5, sixteen pickups, ×2, past the −4, +10, sixteen pickups, ×3, past the ÷3: 210
//   not steered    the pickups on the middle line and the two gates that stand on it: 1 + 16 − 4 + 16 = 29, ÷3 = 9
//   steered badly  nothing, until the −3 at 120 takes the one unit there is
//
// So the first choice comes two seconds in, the second star is out of reach of a run that is not steered, and
// critical mass takes the ×3
export const fixtureLevel: BuiltLevel = {
  id: 'fixture',
  name: 'Fixture',
  play: {
    speed: 10,
    strip: { length: 500, width: 8, walls: [] },
    stars: [60, 200],
    gates: [
      { kind: 'add', by: 5, s: 20, x: -2, width: 3.6 },
      { kind: 'add', by: 2, s: 20, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 120, x: -2, width: 3.6 },
      { kind: 'subtract', by: 3, s: 120, x: 2, width: 3.6 },
      { kind: 'subtract', by: 4, s: 200, x: 0, width: 2.4 },
      { kind: 'divide', by: 2, s: 280, x: -2, width: 3.6 },
      { kind: 'add', by: 10, s: 280, x: 2, width: 3.6 },
      { kind: 'add', by: 30, s: 380, x: -2.6, width: 2.4 },
      { kind: 'multiply', by: 3, s: 380, x: 2.6, width: 2.4 },
      { kind: 'divide', by: 3, s: 450, x: 0, width: 2.4 },
    ],
    pickups: [
      { s: [40, 100], x: 0, every: 4, value: 1 },
      { s: [300, 360], x: 0, every: 4, value: 1 },
    ],
  },
}

// The fixture is shared by every test, so none may change it: a level is built from it, below
function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null) return
  Object.freeze(value)
  for (const inner of Object.values(value)) freeze(inner)
}
freeze(fixtureLevel)

type Numbers = { [key: string]: unknown }

const isNumbers = (value: unknown): value is Numbers => typeof value === 'object' && value !== null && !Array.isArray(value)

// One set of numbers laid over another, as a new one: a number or a list replaces what is under it, and a group
// of numbers is laid over the group under it
function laid(under: Numbers, over: Numbers): Numbers {
  const made: Numbers = { ...under }
  for (const [key, value] of Object.entries(over)) {
    const below = made[key]
    if (value !== undefined) made[key] = isNumbers(value) && isNumbers(below) ? laid(below, value) : value
  }
  return made
}

// The fixture with some of what is played changed, for a test to build its level with and leave the fixture as
// it is. A key given replaces the fixture's whole, and the tuning alone is laid over the fixture's own. A change
// that names only the registry's kinds gives a level a game could write, and any other a level over any tables
export function levelWith(change: Partial<Play>): BuiltLevel
export function levelWith(change: Partial<Play<Specs>>): BuiltLevel<Specs>
export function levelWith(change: Partial<Play<Specs>>): BuiltLevel<Specs> {
  const own: DeepPartial<Tuning> | undefined = fixtureLevel.play.tuning
  const tuning: DeepPartial<Tuning> | undefined = own && change.tuning ? laid(own, change.tuning) : (change.tuning ?? own)
  const play: Play<Specs> = { ...fixtureLevel.play, ...change }
  return { ...fixtureLevel, play: tuning ? { ...play, tuning } : play }
}
