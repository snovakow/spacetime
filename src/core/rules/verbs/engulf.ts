import { numbersFor } from '../kind.ts'
import { hurt } from '../phases/bodies.ts'
import { spend, trade } from '../phases/contact.ts'
import { muster } from '../phases/form.ts'
import type { PreyRule } from '../prey/prey.ts'
import type { World } from '../world.ts'
import type { Verb } from './verb.ts'

interface EngulfNumbers {
  // A factor on what a body that is taken in adds to the count
  gain: number
}

// What a sum of gains may fall short of the whole number it stands for
const slack = 1e-6

// What the verb keeps of a world from one tick to the next: the level's prey rule as the run's tables hold it,
// with its data and its numbers, the verb's own numbers, since a touch is handed none, and what the mass has
// gained that is still short of one of its count, kept in an array as every such number is
interface Kept {
  readonly rule: PreyRule<unknown, object> | null
  readonly spec: { readonly kind: string } | undefined
  readonly preyNumbers: object
  readonly numbers: EngulfNumbers
  readonly gained: Float64Array
}

const kept = new WeakMap<World, Kept>()

function keptFor(world: World): Kept {
  const held = kept.get(world)
  if (!held) throw new Error('The mass was asked to engulf in a world whose run never began the verb.')
  return held
}

// Engulf: the mass does nothing at range, and everything by touch. A body the level's prey rule calls prey is
// taken in whole: it is gone, the count rises by its strength, and the units it adds start where it stood, so
// the mass is seen to swell from what fed it. Any other body is a threat, and costs the mass one for one, as a
// blocker does. Each tick the verb has the prey rule set its marks, since no phase knows a prey rule
export const engulf: Verb<{}, EngulfNumbers> = {
  built: true,
  tuning: { gain: 1 },
  validate: (_spec, level) => (level.play && !level.play.prey ? ['The level plays by engulf and names no prey rule, so nothing is prey.'] : []),
  begin(world, _spec, numbers, context) {
    const spec = context.level.play.prey
    const table = context.kinds.prey
    const rule = spec && Object.hasOwn(table, spec.kind) ? table[spec.kind] : undefined
    kept.set(world, {
      rule: rule?.built ? rule : null,
      spec,
      preyNumbers: spec ? numbersFor(context.tuning, 'prey', spec.kind) : {},
      numbers,
      gained: new Float64Array(1),
    })
  },
  act(world, _spec, _numbers, context) {
    const held = keptFor(world)
    if (held.rule?.step) held.rule.step(world, held.spec, held.preyNumbers, context)
  },
  touch(world, _unit, body, context) {
    const held = keptFor(world)
    if (!held.rule || !held.rule.isPrey(world, body, held.spec)) {
      trade(world, body, context)
      return
    }
    const bodies = world.bodies
    const s = bodies.s[body]
    const x = bodies.x[body]
    // The count is whole, so a gain short of one is kept and counted with the next
    const gained = held.gained
    gained[0] += hurt(world, context, body, bodies.strength[body]) * held.numbers.gain
    const whole = Math.floor(gained[0] + slack)
    if (whole <= 0) return
    gained[0] = Math.max(0, gained[0] - whole)
    world.count += whole
    context.cues.cue('pickup', s, x, whole)
    muster(world, context, s, x, 0)
  },
  meet: spend,
  weigh(world, _spec, target) {
    if (target.body !== undefined) {
      const held = kept.get(world)
      const rule = held?.rule
      if (rule?.weigh) return rule.weigh(world, target.body, held?.spec)
      const strength = world.bodies.strength[target.body]
      return rule?.isPrey(world, target.body, held?.spec) ? strength * (held?.numbers.gain ?? 1) : -Math.min(world.count, strength)
    }
    if (target.blocker !== undefined) return -Math.min(world.count, world.blockers[target.blocker].count)
    return 0
  },
}
