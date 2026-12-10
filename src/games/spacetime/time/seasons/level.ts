// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A herd crosses one valley through a year, at the clock of a week to the second, the concept's own. Its size is
// the valley's ten kilometres, and its date the end of the last ice age, some 10,000 years ago.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'seasons',
  name: 'Seasons',
  place: { size: 1e4, date: -10_000, clock: 604_800 },
})
