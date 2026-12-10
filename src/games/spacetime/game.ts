import { defineGame } from '../../core/index.ts'
import { journey as evolution } from './evolution/journey.ts'
import { journey as space } from './space/journey.ts'
import { journey as time } from './time/journey.ts'

// Spacetime: a crowd runner under one law, that a level starts with one and ends with many. Its journeys in the
// order its two ideas name them: Evolution, then Space and Time, the two of Scale
export const game = defineGame({
  id: 'spacetime',
  title: 'Spacetime',
  journeys: [evolution, space, time],
})
