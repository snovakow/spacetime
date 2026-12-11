import { defineJourney } from '../../../core/index.ts'
import { ending } from './ending.ts'
import { level as firekeepers } from './firekeepers/level.ts'
import { level as firstLight } from './first-light/level.ts'
import { level as rnaWorld } from './rna-world/level.ts'
import { level as secondGenesis } from './second-genesis/level.ts'

// Evolution: one unbroken line from the first star's hydrogen on, a trait kept after each level that offers them.
// Its levels in the order of their dates.
//
// It stands on dates, in years from today with the past below zero, from 13.8 billion years ago and on without
// end. Its rungs are named eras, and the last, God, is its horizon: a mark that keeps one distance ahead of the
// view, never nearer. Its three dates to come are orders of magnitude, each from the reference it names

// Today, as a year of the common era, for the rungs that begin or end at a year
const today = 2026

export const journey = defineJourney({
  id: 'evolution',
  name: 'Evolution',
  rules: ['lineage'],
  levels: [firstLight, rnaWorld, firekeepers, secondGenesis],
  along: 'date',
  span: { from: -13.8e9, to: null, home: 0 },
  rungs: [
    { id: 'dawn', name: 'Dawn', from: -13.8e9, to: -13.2e9 },
    { id: 'forge', name: 'Forge', from: -13e9, to: -4.5e9 },
    { id: 'soup', name: 'Soup', from: -4e9, to: -1.8e9 },
    { id: 'bloom', name: 'Bloom', from: -1.2e9, to: -252e6 },
    { id: 'tooth', name: 'Tooth', from: -252e6, to: -2e6 },
    { id: 'hand', name: 'Hand', from: -2e6, to: -1e4 },
    { id: 'wall', name: 'Wall', from: -1e4, to: 1800 - today },
    { id: 'engine', name: 'Engine', from: 1800 - today, to: 0 },
    { id: 'next', name: 'Next', from: 0, to: 1e14 },
    { id: 'god', name: 'God', horizon: true },
  ],
  marks: [
    {
      id: 'death-of-the-sun',
      name: 'The death of the Sun',
      at: 5e9,
      source: 'Wikipedia, Sun: in about 5 billion years the Sun leaves the main sequence and becomes a red giant',
    },
    {
      id: 'last-star',
      name: 'The last star',
      at: 1e14,
      source: 'Wikipedia, Future of an expanding universe: the era of stars lasts to about 10¹⁴ years after the Big Bang',
    },
    {
      id: 'last-black-hole',
      name: 'The last black hole',
      at: 1e100,
      source: 'Wikipedia, Future of an expanding universe: the era of black holes lasts to about 10¹⁰⁰ years',
    },
  ],
  // Between two of its levels a counter runs through the years that pass, for four seconds
  passage: { along: 'date', steps: [{ ticks: 240, beats: [{ kind: 'count', by: 'years' }] }] },
  // Its ending stands on its last rung, the horizon
  ending: { ...ending, rung: 'god' },
})
