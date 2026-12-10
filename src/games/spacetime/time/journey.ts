import { defineJourney } from '../../../core/index.ts'
import { level as eon } from './eon/level.ts'
import { level as laser } from './laser/level.ts'
import { level as lightning } from './lightning/level.ts'
import { level as seasons } from './seasons/level.ts'

// Time: the same journey as Space's, through clocks, with the pace under the thumb. Its levels from the fastest
// clock to the slowest
export const journey = defineJourney({
  id: 'time',
  name: 'Time',
  rules: ['pace'],
  levels: [laser, lightning, seasons, eon],
})
