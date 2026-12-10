import { defineJourney } from '../../../core/index.ts'
import { level as firekeepers } from './firekeepers/level.ts'
import { level as firstLight } from './first-light/level.ts'
import { level as rnaWorld } from './rna-world/level.ts'
import { level as secondGenesis } from './second-genesis/level.ts'

// Evolution: one unbroken line from the first star's hydrogen on, a trait kept after each level that offers them.
// Its levels in the order of their dates
export const journey = defineJourney({
  id: 'evolution',
  name: 'Evolution',
  rules: ['lineage'],
  levels: [firstLight, rnaWorld, firekeepers, secondGenesis],
})
