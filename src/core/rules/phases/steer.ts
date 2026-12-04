import { tickLength } from '../clock.ts'
import type { Phase } from '../step.ts'

interface SteerNumbers {
  // How far across the strip the centre moves in a second, at the most
  rate: number
}

// Moves the centre across the strip towards where the intent asks, at a limited rate. Steering is in real time:
// the pace, which scales the rest of the world, leaves it as it is
export const steer: Phase<SteerNumbers> = {
  tuning: { rate: 12 },
  run(world, context) {
    if (world.count <= 0) return
    const asked = context.intent.steer
    // An intent that is no number asks for nothing
    if (Number.isNaN(asked)) return
    const half = context.level.play.strip.width / 2
    const most = context.tuning.phases.steer.rate * tickLength
    const centre = world.centre
    const gap = Math.max(-1, Math.min(1, asked)) * half - centre.x
    centre.x += Math.max(-most, Math.min(most, gap))
  },
}
