import { fixtureLevel } from '../rules/fixture.ts'
import type { Manifest } from './manifest.ts'

// The core's own small game, for the core's tests and for the page that plays the core with no game: one journey
// of the rules' own level, under no rules. It cannot be changed
export const fixtureGame: Manifest = Object.freeze({
  id: 'fixture',
  title: 'Fixture',
  journeys: Object.freeze([Object.freeze({ id: 'fixture', name: 'Fixture', rules: Object.freeze([]), levels: Object.freeze([fixtureLevel]) })]),
})
