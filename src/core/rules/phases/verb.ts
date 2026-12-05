import { numbersFor } from '../kind.ts'
import type { Phase } from '../step.ts'

interface VerbNumbers {
  // A factor on how far the level's verb reaches: 1 when neutral
  reach: number
}

// Has the level's verb do what the mass does by itself, each tick. What a touch does, and what the mass makes
// of a blocker it meets, are asked of the same verb by the phases that find them, so a verb is one file and no
// phase knows one from another
export const verb: Phase<VerbNumbers> = {
  tuning: { reach: 1 },
  run(world, context) {
    const spec = context.level.play.verb
    if (!spec) return
    const table = context.kinds.verbs
    const kind = Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    if (kind?.built && kind.act) kind.act(world, spec, numbersFor(context.tuning, 'verbs', spec.kind), context)
  },
}
