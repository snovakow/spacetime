import { defineGame } from '../../core/index.ts'
import { journey as space } from './space/journey.ts'

// Spacetime: a crowd runner under one law, that a level starts with one and ends with many
export const game = defineGame({
  id: 'spacetime',
  title: 'Spacetime',
  journeys: [space],
})
