import type { Element } from '../elements/element.ts'
import { numbersFor } from '../kind.ts'
import type { Hazard, Specs } from '../level.ts'
import type { Outlook } from '../pilot.ts'
import type { Phase, StepContext } from '../step.ts'
import { isOpen } from '../window.ts'
import type { HazardState, World } from '../world.ts'
import { hazardAt } from '../world.ts'

interface ElementsNumbers {
  // A factor on what every element takes of the mass, 1 when neutral, which a trait may lower
  drain: number
}

// The element a hazard is, where its kind is built
function kindOf(hazard: Hazard<Specs>, context: StepContext): Element<unknown, object> | null {
  const table = context.kinds.elements
  const kind = Object.hasOwn(table, hazard.kind) ? table[hazard.kind] : undefined
  return kind?.built ? kind : null
}

// Whether a hazard is at work, warning or striking: what it has begun then runs to its end, whatever its window
const atWork = (state: HazardState): boolean => state.stage === 'warning' || state.stage === 'striking'

// What the mass covers across the strip, kept here and written over for each scout, so that none is made in one
const spanned = { off: 0, width: 0 }

function span(world: World): void {
  const units = world.units
  const centre = world.centre
  let low = centre.x
  let high = centre.x
  for (let row = 0; row < units.count; row++) {
    if (units.x[row] < low) low = units.x[row]
    if (units.x[row] > high) high = units.x[row]
  }
  spanned.off = (low + high) / 2 - centre.x
  spanned.width = high - low
}

// One hazard, noted for the pilot by what its kind says meeting it would cost. Any unit may meet it, so to the
// centre it is as wide as the mass, about where the mass stands
function note(world: World, place: number, outlook: Outlook, kind: Element<unknown, object>): void {
  if (!kind.weigh) return
  const worth = kind.weigh(world, place)
  if (worth === 0) return
  const state = world.hazards[place]
  outlook.note(state.s, state.x - spanned.off, state.width + spanned.width, worth)
}

// Steps every hazard the level places while its own window of time is open, and past it while it warns or strikes:
// so a hazard begins only while its window is open, and once begun is stepped to its end. So is the attack a boss
// in play has under way, which the boss begins only while that attack's window is open. What an element takes of
// the mass is its own to say, by this phase's drain
export const elements: Phase<ElementsNumbers> = {
  tuning: { drain: 1 },
  run(world, context) {
    const hazards = world.hazards
    if (hazards.length === 0) return
    const play = context.level.play
    const own = play.hazards
    if (own) {
      for (let place = 0; place < own.length; place++) {
        const hazard = own[place]
        if (hazard.open && !isOpen(hazard.open, world.time) && !atWork(hazards[place])) continue
        const kind = kindOf(hazard, context)
        if (kind) kind.step(world, place, hazard, numbersFor(context.tuning, 'elements', hazard.kind), context)
      }
    }
    const boss = world.boss
    if (!boss || boss.attack < (own?.length ?? 0)) return
    const attack = hazardAt(play, boss.attack)
    if (!attack) return
    const kind = kindOf(attack, context)
    if (kind) kind.step(world, boss.attack, attack, numbersFor(context.tuning, 'elements', attack.kind), context)
  },
  scout(world, outlook, context) {
    const hazards = world.hazards
    if (hazards.length === 0) return
    const play = context.level.play
    const own = play.hazards
    let spannedYet = false
    for (let place = 0; place < hazards.length; place++) {
      if (hazards[place].stage !== 'warning') continue
      const boss = world.boss
      if (place >= (own?.length ?? 0) && (!boss || boss.attack !== place)) continue
      const hazard = hazardAt(play, place)
      if (!hazard) continue
      const kind = kindOf(hazard, context)
      if (!kind) continue
      if (!spannedYet) {
        span(world)
        spannedYet = true
      }
      note(world, place, outlook, kind)
    }
  },
}
