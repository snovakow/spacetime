import type { Look } from '../render/look.ts'
import { emptyCounts } from '../render/stage.ts'
import type { DrawCounts } from '../render/stage.ts'
import { tickLength } from '../rules/clock.ts'
import type { FrameView } from './frame.ts'
import type { Follower } from './host.ts'

// The harness does to the page what no player can, where the page's address asks for it, so that a headless
// check can prove what otherwise takes a fault: it loses the renderer's device at a second of play, and it
// takes the look down and up a number of times and counts what the renderer holds before and after. The load
// the address asks for is burnt by the frame itself, at its start, where it is timed with the frame's work.
//
// It writes data-cycle, once the cycles are done: how many there were, and the geometries and the textures the
// renderer held before the first and after the last. A look that is taken down whole leaves the two the same

// The frames drawn before the first count, once the stage has built and drawn what it was handed: by then the
// renderer has made everything it makes once and keeps
const settle = 30
// The frames drawn between one change of the look and the next: the stage takes a change up in the frame after
// it, and draws it
const between = 2
// The frames a look that is still loading is waited for before the cycles are made without it
const patience = 600
// What stands in for a variant while the plain look is cycled, so that the stage is handed something new
const marker = 'cycle'
// What is still owed of a hold, in seconds, that counts as none
const reached = 1e-9

export const harness: Follower = (host) => {
  const { store, flags, readout } = host
  if (flags.lose === null && flags.cycle === null) return () => {}

  // The forced loss, once on a page: at the first frame whose run has played as long as the address says
  let lose = flags.lose
  const loseNow = (): void => {
    if (store.getState().drawing === 'webgpu') host.lose()
    else console.info('There is no WebGPU device to lose: the page is drawing with WebGL 2')
  }

  // The cycles: how many are left, how many frames are waited before the next change, and whether the look is
  // down. A cycle takes the look down, to the plain look, and up again; where the look in hand is the plain one
  // already, each of the two is the plain look taken down and built again
  const counts: DrawCounts = emptyCounts()
  let left = flags.cycle ?? 0
  let cycling = flags.cycle !== null
  let begun = false
  let waited = 0
  let loading = 0
  let down = false
  let before: [number, number] = [0, 0]
  let look: Look | null = null
  let variant: string | null = null

  // The key the level in hand names its look by, as the actions ask for it
  const lookKey = (): string | undefined => {
    const id = store.getState().level
    for (const journey of host.game.journeys) for (const level of journey.levels) if (level.id === id) return level.look ?? host.looks.own
    return host.looks.own
  }
  const held = (): [number, number] => {
    host.counts(counts)
    return [counts.geometries, counts.textures]
  }
  // Each change is made once the frame is done, so that no state of the store changes inside one
  const takeDown = (): void => store.setState({ look: null, variant: look ? variant : marker })
  const putUp = (): void => store.setState({ look, variant })

  function cycle(view: FrameView): void {
    const state = store.getState()
    if (!begun) {
      // Not before the stage has built and drawn what it holds, a run has begun and, where the address holds
      // the run, the run is held; and not before the level's look has come, where it names one
      if (state.ready === null || (view.run !== null && view.tick === 0)) return
      if (flags.at !== null && view.run !== null && flags.at - (view.tick + view.alpha) * tickLength > reached) return
      const key = lookKey()
      if (key !== undefined && state.look === null && loading++ < patience) return
      if (waited++ < settle) return
      begun = true
      waited = 0
      look = state.look
      variant = state.variant
      before = held()
      if (left === 0) down = false
    }
    if (waited-- > 0) return
    if (left === 0 && !down) {
      cycling = false
      readout.set('cycle', JSON.stringify({ cycles: flags.cycle, before, after: held() }))
      return
    }
    if (down) left -= 1
    queueMicrotask(down ? putUp : takeDown)
    down = !down
    waited = between
  }

  return host.onFrame((view) => {
    if (lose !== null && view.run !== null && view.tick * tickLength >= lose) {
      lose = null
      queueMicrotask(loseNow)
    }
    if (cycling) cycle(view)
  })
}
