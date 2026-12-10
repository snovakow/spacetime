// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A band carries flame across a frozen steppe at night. Its date is the concept's own, its size the band's own
// span, and its clock a second for ten minutes, so that a level is about a night.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'firekeepers',
  name: 'Firekeepers',
  place: { size: 10, date: -400_000, clock: 600 },
})
