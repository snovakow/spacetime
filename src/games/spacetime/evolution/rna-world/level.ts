// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A strand copies itself in a volcanic pool. Its date is the concept's own, its size a strand of a hundred or so
// bases, and its clock a second for a minute, at which a strand copies itself a few times in a level.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'rna-world',
  name: 'RNA World',
  place: { size: 1e-8, date: -4_000_000_000, clock: 60 },
})
