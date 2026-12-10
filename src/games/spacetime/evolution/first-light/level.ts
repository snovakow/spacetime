// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// In total dark, a wisp gathers hydrogen into the first star. Its date is the concept's own, and its size about a
// light year, the cloud a first star collapses from. Its clock is a second for 10^12 s, some 32,000 years, so
// that a level spans about the two million years such a cloud takes to collapse.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'first-light',
  name: 'First Light',
  place: { size: 1e16, date: -13_600_000_000, clock: 1e12 },
})
