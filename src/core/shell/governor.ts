import { nextTier } from '../render/quality.ts'
import type { Tier } from '../render/quality.ts'
import type { Run } from '../rules/run.ts'
import type { Follower } from './host.ts'

// The governor corrects the tier by the frame times it measures. The first guess at a tier reads only what a
// page can of its device; the governor times the frames of a run as they come, one to the next, and asks the
// tiers' own rule where their mean stands. It steps down a tier at once, in play, since a run that stutters is
// worse than one that is redrawn; it steps up only as the next run begins, by the mean of the whole run before
// it, and never to a tier it has stepped down from on this page, so the tier settles and does not swing. A tier
// pinned by the page's address or by the player's setting is left alone. It says each step in the console, with
// the tick of the run it was decided at, and the read-out's tier follows the store

// The frames a mean is taken over while a run plays
const span = 120
// The frames passed over as a run begins and after a step, while what is drawn is built anew
const settle = 60
// The longest one frame counts as, in seconds: a tab left and come back to is no measure of the device
const longest = 1 / 15

const rank: Readonly<Record<Tier, number>> = { phone: 0, mid: 1, full: 2 }

// Where each number the governor keeps stands in its array. They are kept in one, and not in variables of its
// functions, since they are written in every frame and a number with a fraction written to such a variable is
// made anew at every write: the seconds and the frames of the span in hand, the frames still passed over, and
// the seconds and the frames of the whole run
const at = { sum: 0, frames: 1, wait: 2, runSum: 3, runFrames: 4 } as const

export const governor: Follower = (host) => {
  const { store, flags } = host
  const kept = new Float64Array(5)
  let run: Run | null = null
  // The tiers stepped down from on this page
  const failed = new Set<Tier>()
  // A step owed, with the tier it is made from, the mean that asked for it and the tick it was decided at. It is
  // made once the frame is done, so that no state of the store, and so none of React's, changes inside one
  let owed: { from: Tier; to: Tier; mean: number; tick: number } | null = null

  const pinned = (): boolean => flags.tier !== null || store.getState().settings.quality !== 'auto'

  const step = (): void => {
    const asked = owed
    owed = null
    if (!asked || pinned() || store.getState().tier !== asked.from) return
    const down = rank[asked.to] < rank[asked.from]
    console.info(`Quality steps ${down ? 'down' : 'up'} from ${asked.from} to ${asked.to} at tick ${asked.tick}: a frame came every ${(asked.mean * 1000).toFixed(1)} ms`)
    store.setState({ tier: asked.to })
  }
  const owe = (to: Tier, mean: number, tick: number): void => {
    owed = { from: store.getState().tier, to, mean, tick }
    queueMicrotask(step)
  }

  return host.onFrame((view) => {
    if (view.run !== run) {
      // A run ends, or one begins. What a run measured is kept past any screen with no run that follows it, a
      // card or a passage, until the next run begins; where it kept up over its whole length, that one is drawn
      // a tier up
      run = view.run
      if (!run) return
      if (kept[at.runFrames] >= span && !pinned()) {
        const mean = kept[at.runSum] / kept[at.runFrames]
        const to = nextTier(store.getState().tier, mean)
        if (to !== null && rank[to] > rank[store.getState().tier] && !failed.has(to)) owe(to, mean, view.tick)
      }
      kept.fill(0)
      kept[at.wait] = settle
      return
    }
    if (!run || store.getState().screen !== 'playing') return
    if (kept[at.wait] > 0) {
      kept[at.wait] -= 1
      return
    }
    const seconds = Math.min(view.seconds, longest)
    kept[at.sum] += seconds
    kept[at.frames] += 1
    kept[at.runSum] += seconds
    kept[at.runFrames] += 1
    if (kept[at.frames] < span) return
    const mean = kept[at.sum] / kept[at.frames]
    kept[at.sum] = 0
    kept[at.frames] = 0
    if (pinned()) return
    const tier = store.getState().tier
    const to = nextTier(tier, mean)
    if (to === null || rank[to] > rank[tier]) return
    // Too slow: down a tier, now. What the run has measured so far was measured at the tier it leaves
    failed.add(tier)
    owe(to, mean, view.tick)
    kept[at.runSum] = 0
    kept[at.runFrames] = 0
    kept[at.wait] = settle
  })
}
