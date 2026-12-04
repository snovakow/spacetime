import type { Result } from '../run.ts'
import type { Phase } from '../step.ts'
import type { World } from '../world.ts'
import { arrived, courseLength, travelled } from './advance.ts'

// A level ends once, and the world has no place for how it ended, so each world's result is kept here beside it,
// and goes when the world does
const results = new WeakMap<World, Result>()

// How the level played in a world ended, or null while it is still played
export function resultOf(world: World): Result | null {
  return results.get(world) ?? null
}

interface FinishNumbers {
  // The ticks after which a level that has not ended ends unfinished: three times the longest a level may last
  limit: number
}

// Ends the level, once: lost where the mass is gone, finished where it stands at the end of its course, and
// unfinished, which is a loss, where the limit has passed. Finishing wins a star, and the level's two counts win
// the second and the third, which is critical mass. The world steps on after its result
export const finish: Phase<FinishNumbers> = {
  tuning: { limit: 13500 },
  run(world, context) {
    if (results.has(world)) return
    const play = context.level.play
    // The tick in hand is counted once its phases have run
    const ticks = world.tick + 1
    let finished = false
    if (world.count > 0) {
      if (arrived(world, play)) finished = true
      else if (ticks < context.tuning.phases.finish.limit) return
    }

    const { s, x } = world.centre
    const count = Math.max(0, world.count)
    world.count = count
    let stars: Result['stars'] = 0
    if (finished) {
      stars = count >= play.stars[1] ? 3 : count >= play.stars[0] ? 2 : 1
      for (let star = 1; star <= stars; star++) context.cues.cue('star', s, x, star)
      if (stars === 3) context.cues.cue('critical', s, x, count)
      context.cues.cue('finish', s, x, count)
    } else context.cues.cue('lost', s, x, count)
    results.set(world, { finished, count, stars, ticks, progress: Math.max(0, Math.min(1, travelled(world, play) / courseLength(play))) })
  },
}
