import type { Phase } from '../step.ts'
import { isOpen } from '../window.ts'

// A centre stopped at a wall from its left stands this far short of it, so that it is on the left of the wall
// and not on it
const sliver = 1e-3

// Opens and shuts each wall by its window of time, and keeps the centre from crossing one that is shut. A wall
// with no window stays as it is until something of the level frees it. A place on a wall's own line counts as
// on its right, here as where the lanes are read
export const walls: Phase = {
  tuning: {},
  run(world, context) {
    const list = context.level.play.strip.walls
    const centre = world.centre
    for (let place = 0; place < list.length; place++) {
      const wall = list[place]
      const state = world.walls[place]
      if (wall.open) {
        const open = isOpen(wall.open, world.time)
        if (open !== state.open) {
          state.open = open
          state.since = world.tick
        }
      }
      if (state.open || centre.s < wall.s[0] || centre.s > wall.s[1]) continue
      const wasRight = centre.lastX >= wall.x
      if (centre.x >= wall.x !== wasRight) centre.x = wasRight ? wall.x : wall.x - sliver
    }
  },
}
