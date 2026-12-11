import { fixtureLevel } from '../rules/fixture.ts'
import type { BuiltLevel } from '../rules/level.ts'
import { saySpan } from '../scale/format.ts'
import type { Manifest } from './manifest.ts'

// The core's own small game, for the core's tests and for the page that plays the core with no game. It is one
// of everything a game may declare around its levels, as small as each can be: one axis, a clock; one journey of
// two levels, which are the rules' own level at two places on that axis, under one rule; one idea, whose map is
// that journey's ladder, with a hand at every power; a passage of one beat between the two, an ending of one
// beat after them, and one dial. It cannot be changed

// A level lasts fifty seconds, so it stands on the ladder at fifty times its clock
const lasts = 50

const near: BuiltLevel = { ...fixtureLevel, place: { clock: 1 } }
const far: BuiltLevel = { ...fixtureLevel, id: 'fixture-far', name: 'Fixture, far', place: { clock: 1000 } }

export const fixtureGame: Manifest = {
  id: 'fixture',
  title: 'Fixture',
  axes: { clock: { name: 'Clock', format: saySpan } },
  ideas: [{ id: 'fixture', name: 'Fixture', journeys: ['fixture'], map: { kind: 'ladders' } }],
  journeys: [
    {
      id: 'fixture',
      name: 'Fixture',
      rules: ['fuse'],
      levels: [near, far],
      along: 'clock',
      span: { from: 1e-3, to: 1e6, home: 1 },
      levelSpan: lasts,
      rungs: [
        { id: 'near', name: 'Near', from: 1e-3, to: 1e3 },
        { id: 'far', name: 'Far', from: 1e3, to: 1e6 },
      ],
      marks: [{ id: 'beat', name: 'Beat', at: 1, source: 'A second, which the ladder is measured from' }],
      hands: true,
      passage: { along: 'clock', steps: [{ beats: [{ kind: 'regear' }] }] },
      dials: { clock: 'clock', marks: ['beat'] },
      ending: { name: 'The end', opensAfter: 'last-built', skip: 'after-first', steps: [{ ticks: 180, beats: [{ kind: 'one' }] }] },
    },
  ],
}

// The game is shared by every test and by the page, so none may change it
function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return
  Object.freeze(value)
  for (const inner of Object.values(value)) freeze(inner)
}
freeze(fixtureGame)
