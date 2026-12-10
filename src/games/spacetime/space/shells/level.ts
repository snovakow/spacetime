// Not built yet.
import { defineLevel } from '../../../../core/index.ts'

// A bare nucleus gathers its electrons, at the size of an atom. Its date is when the first atoms held their
// electrons, some 380,000 years after the start, and its clock a second for 10^-16 s, about the time an electron
// takes to go once round a hydrogen atom.
//
// Nothing is played yet, so the level is drawn on its map named and locked. Its place is proposed: its size in
// metres, its date in years from today, the past below zero, and its clock in seconds a second of play. Its own
// work gives each a source
export const level = defineLevel({
  id: 'shells',
  name: 'Shells',
  place: { size: 1e-10, date: -13_800_000_000, clock: 1e-16 },
})
