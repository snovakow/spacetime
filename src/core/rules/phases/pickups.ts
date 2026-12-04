import { gridOf } from '../grid.ts'
import type { Phase } from '../step.ts'
import { remove } from '../world.ts'
import { muster } from './form.ts'

interface PickupsNumbers {
  // How near a unit must come to a pickup to take it
  reach: number
  // A factor on what a pickup gives
  gain: number
}

// What a sum of gains may fall short of the whole number it stands for
const slack = 1e-6

// Takes each pickup a unit of the mass comes within reach of, once. What it gives is added to the tally of what
// the mass has gathered, by the pickup's type, and the count rises by each whole number the tally passes, so a
// gain that is no whole number is neither dropped nor rounded up. The unit a pickup adds starts at the pickup
export const pickups: Phase<PickupsNumbers> = {
  tuning: { reach: 0.5, gain: 1 },
  run(world, context) {
    const crowd = world.pickups
    if (crowd.count === 0 || world.count <= 0) return
    const numbers = context.tuning.phases.pickups
    const reach = numbers.reach

    // Where the mass stands, so that the grid is laid only in a tick that has a pickup near it
    const units = world.units
    let near = Infinity
    let far = -Infinity
    let left = Infinity
    let right = -Infinity
    for (let row = 0; row < units.count; row++) {
      if (units.s[row] < near) near = units.s[row]
      if (units.s[row] > far) far = units.s[row]
      if (units.x[row] < left) left = units.x[row]
      if (units.x[row] > right) right = units.x[row]
    }

    const grid = gridOf(units, context.level.play.strip)
    let laid = false
    const gathered = world.gathered
    for (let row = crowd.count - 1; row >= 0; row--) {
      const s = crowd.s[row]
      const x = crowd.x[row]
      if (s < near - reach || s > far + reach || x < left - reach || x > right + reach) continue
      if (!laid) {
        grid.fill(units)
        laid = true
      }
      if (grid.nearest(s, x, reach) < 0) continue
      const type = Math.min(crowd.type[row], gathered.length - 1)
      const had = Math.floor(gathered[type] + slack)
      gathered[type] += crowd.strength[row] * numbers.gain
      const gained = Math.floor(gathered[type] + slack) - had
      remove(crowd, row)
      world.count += gained
      context.cues.cue('pickup', s, x, gained)
      if (gained > 0) {
        muster(world, context, s, x, 0)
        // Following the count adds rows and may move others, so the grid is laid again before it is next asked
        laid = false
      }
    }
  },
  scout(world, outlook, context) {
    const crowd = world.pickups
    if (crowd.count === 0) return
    const numbers = context.tuning.phases.pickups
    const centre = world.centre

    // A pickup is taken by any unit, so to the centre it is as wide as the mass, about where the mass stands
    const units = world.units
    let low = centre.x
    let high = centre.x
    for (let row = 0; row < units.count; row++) {
      if (units.x[row] < low) low = units.x[row]
      if (units.x[row] > high) high = units.x[row]
    }
    const off = (low + high) / 2 - centre.x
    const width = high - low + 2 * numbers.reach
    for (let row = 0; row < crowd.count; row++) {
      if (Math.abs(crowd.s[row] - centre.s) > outlook.reach) continue
      outlook.note(crowd.s[row], crowd.x[row] - off, width, crowd.strength[row] * numbers.gain)
    }
  },
}
