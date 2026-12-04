import { numbersFor } from '../kind.ts'
import type { Phase } from '../step.ts'

// Lets each of the journey's own rules act, in their order. One that is not built yet is passed over
export const journeyRules: Phase = {
  tuning: {},
  run(world, context) {
    const table = context.kinds.journeyRules
    for (let place = 0; place < context.rules.length; place++) {
      const id = context.rules[place]
      const rule = Object.hasOwn(table, id) ? table[id] : undefined
      if (rule?.built && rule.step) rule.step(world, numbersFor(context.tuning, 'journeyRules', id), context)
    }
  },
}
