// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A convoy grinds rocks into ore and ore into ships, at the size of the inner planets' orbits. Its date is two
// centuries on, when an outpost might be founded there, and its clock a second for some 28 hours, at which a
// convoy crosses its stretch of the belt in a level.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'the-belt',
  name: 'The Belt',
  place: { size: 1e11, date: 200, clock: 100_000 },
})
