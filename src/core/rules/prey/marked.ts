import type { Window } from '../window.ts'
import { isOpen, windowFaults } from '../window.ts'
import { noGroup } from '../world.ts'
import type { PreyRule } from './prey.ts'

// One of the level's groups of bodies that is marked, and when: while its window of time is open, in the world's
// seconds, or from the level's start to its end where it has none
interface Mark {
  readonly group: number
  readonly open?: Window
}

interface MarkedSpec {
  // Which of the level's groups of bodies are marked, by their places in its list, and when. A group no mark
  // names is never prey
  readonly marks: readonly Mark[]
}

// Where a body keeps its mark among its four numbers
const mark = 2

// Whether each group is marked in the tick in hand, by the group's place. It is kept here and written over each
// tick, so that none is made in a step; a body of no group reads its last entry, which is never set
const on = new Uint8Array(noGroup + 1)

// Prey by mark: a body is a threat until it is marked, and the level's data says which groups are marked and
// when. Each tick every body is given its group's mark, so a body's young, which keep its group, are marked
// with it, and a mark that comes or goes is on every body of its group in the same tick
export const marked: PreyRule<MarkedSpec> = {
  built: true,
  tuning: {},
  step(world, spec, _numbers, context) {
    const bodies = world.bodies
    if (bodies.count === 0) return
    const groups = context.level.play.bodies?.length ?? 0
    for (let group = 0; group < groups; group++) on[group] = 0
    const marks = spec.marks
    for (let place = 0; place < marks.length; place++) {
      const one = marks[place]
      if (one.group >= 0 && one.group < groups && (!one.open || isOpen(one.open, world.time))) on[one.group] = 1
    }
    for (let row = 0; row < bodies.count; row++) bodies.state[row * 4 + mark] = on[bodies.group[row]]
  },
  isPrey: (world, body) => world.bodies.state[body * 4 + mark] !== 0,
  validate(spec, level) {
    const faults: string[] = []
    const groups = level.play?.bodies?.length ?? 0
    spec.marks.forEach((one, place) => {
      const holder = `Mark ${place}`
      if (!Number.isInteger(one.group) || one.group < 0 || one.group >= groups) faults.push(`${holder} names group of bodies ${one.group}, which the level does not hold.`)
      if (one.open) faults.push(...windowFaults(one.open, holder))
    })
    return faults
  },
}
