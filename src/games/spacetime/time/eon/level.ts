// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A small galaxy drifts along a filament, at the clock of 100 million years to the second, the concept's own. Its
// size is the galaxy's some 30,000 parsecs, and its date ten billion years ago, when such galaxies were still
// gathering.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'eon',
  name: 'Eon',
  place: { size: 1e21, date: -10_000_000_000, clock: 3.15576e15 },
})
