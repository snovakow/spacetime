import { defineJourney } from '../../../core/index.ts'
import { level as greenwood } from './greenwood/level.ts'

// Space: a journey out through scale, each level's final mass fused into the first unit of the next
export const journey = defineJourney({
  id: 'space',
  name: 'Space',
  rules: ['fuse'],
  levels: [greenwood],
})
