// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// Built life holds its garden against runaway copies of itself. Its date is the concept's own, a century on, its
// size a built cell's, and its clock a second for a minute, at which copies that double as bacteria do double a
// few times in a level.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'second-genesis',
  name: 'Second Genesis',
  place: { size: 1e-6, date: 100, clock: 60 },
})
