import type { StoreApi } from 'zustand/vanilla'
import type { SequencePlay } from '../game/sequence.ts'
import type { Steer } from '../input/steer.ts'
import type { DrawCounts, Stage } from '../render/stage.ts'
import { emptyCounts } from '../render/stage.ts'
import { createClock, tickLength } from '../rules/clock.ts'
import type { Result, Run } from '../rules/run.ts'
import type { Flags } from './flags.ts'
import type { Readout } from './host.ts'
import type { GameState } from './store.ts'

// One clock is in play at a time: a run counts ticks while a level plays, a sequence counts them in a passage or
// an ending, and on any other screen the host counts its own. The one frame moves whichever it is, a few ticks at
// the most, and then hands every listener this view of it

export interface FrameView {
  readonly run: Run | null
  readonly sequence: SequencePlay | null
  // The clock in play: the run's, the sequence's, or the screen's own
  readonly tick: number
  // 0 to 1 past its last step
  readonly alpha: number
  // The seconds the frame took
  readonly seconds: number
}

// What the one frame works with, which the host holds
export interface FrameParts {
  readonly store: StoreApi<GameState>
  readonly steer: Steer
  readonly readout: Readout
  readonly flags: Flags
  // The stage the Canvas has made, or null while none is attached
  stage(): Stage | null
  // Hands a run's result to the store
  finish(result: Result): void
}

export interface OneFrame {
  // The frame: input, the one clock in play, a level's result to the store once, the stage's render, then the
  // listeners. It gives false, and moves no clock, while no stage is attached
  run(seconds: number): boolean
  // Listens to every frame, after it is drawn, and gives the way to stop
  listen(listener: (view: FrameView) => void): () => void
  // A stage has been attached in place of another: what was read of a hold is read again from it
  restaged(): void
}

// The frames passed over before a frame's or a step's time is counted: the first ones build what they draw
const warmUp = 60
// What is still owed of a hold, in seconds, that counts as none
const reached = 1e-9
// The most ticks the screen's own clock takes in one frame
const ownSteps = 5

const round = (value: number, places = 3): number => Math.round(value * 10 ** places) / 10 ** places

// Where each number the frame keeps stands in its array. They are kept in one, and not in variables of this
// file's functions, since a number with a fraction written to such a variable is made anew on the heap at every
// write, and these are written in every frame
const at = { frames: 0, frameSum: 1, frameWorst: 2, frameCount: 3, stepSum: 4, stepWorst: 5, stepCount: 6, ownTick: 7, begun: 8, stepped: 9 } as const

export function createFrame(parts: FrameParts): OneFrame {
  const { store, steer, readout, flags } = parts
  const kept = new Float64Array(10)
  const own = createClock()
  const view: { -readonly [Key in keyof FrameView]: FrameView[Key] } = { run: null, sequence: null, tick: 0, alpha: 0, seconds: 0 }
  const counts: DrawCounts = emptyCounts()
  let listeners: readonly ((view: FrameView) => void)[] = []

  // The run the frames have been moving, the run whose hold has been read, and the run whose result was taken
  let current: Run | null = null
  let heldRead: Run | null = null
  let taken: Run | null = null
  // A result seen in a frame, handed to the store as soon as the frame is done, so that no state of the store,
  // and so none of React's, changes inside one
  let owed: Result | null = null
  const handOver = (): void => {
    const result = owed
    owed = null
    if (result) parts.finish(result)
  }

  // How much of a frame's seconds the clock in play may take: all of them, or no more than is left before the
  // hold the address asks for, so that the clock stops exactly there, on the same tick on every load
  const allowed = (seconds: number, tick: number, alpha: number): number => {
    if (flags.at === null) return seconds
    const left = flags.at - (tick + alpha) * tickLength
    return left > reached ? Math.min(seconds, left) : 0
  }
  const isHeld = (tick: number, alpha: number): boolean => flags.at !== null && flags.at - (tick + alpha) * tickLength <= reached

  const timing = (sum: number, count: number, worst: number): string => JSON.stringify(count > 0 ? [round(sum / count), round(worst)] : [])

  // What a check reads of the run and the stage, written at a hold and at the first result. It is the only place
  // the frame makes anything, and it does so once at each
  function write(run: Run, stage: Stage): void {
    stage.counts(counts)
    const world = run.world
    readout.set('tick', run.tick)
    readout.set('count', run.count)
    readout.set('x', round(world.centre.x))
    readout.set('pace', round(world.pace))
    readout.set('sight', JSON.stringify([counts.sight === Infinity ? 'none' : round(counts.sight), round(counts.sightRow, 1)]))
    readout.set('frame-ms', timing(kept[at.frameSum], kept[at.frameCount], kept[at.frameWorst]))
    readout.set('step-ms', timing(kept[at.stepSum], kept[at.stepCount], kept[at.stepWorst]))
    readout.set('draws', JSON.stringify([counts.draws, counts.squads]))
    readout.set('instances', JSON.stringify(counts.instances))
    readout.set('geometries', counts.geometries)
    readout.set('textures', counts.textures)
    readout.set('texture-bytes', counts.textureBytes)
    readout.set('plain', JSON.stringify(counts.plain))
    readout.set('motion', JSON.stringify([round(counts.motion.near), round(counts.motion.squad)]))
    readout.set('seam', round(counts.seam))
    readout.set('loop', round(counts.loop))
    readout.set('flashes', counts.flashes)
    readout.set('shake', round(counts.shake))
    const rig = counts.rig
    readout.set('rig', JSON.stringify({ yaw: round(rig.yaw), pitch: round(rig.pitch), fastest: round(rig.fastest), ahead: round(rig.ahead) }))
    readout.set('lod', JSON.stringify(counts.lod))
  }

  // A run has come into play: what was read of the last one is cleared, and the times are counted afresh
  function begin(run: Run | null): void {
    current = run
    heldRead = null
    kept.fill(0, at.frames, at.stepCount + 1)
    if (!run) return
    readout.set('held', 'false')
    readout.set('result', '')
  }

  return {
    run(seconds) {
      const stage = parts.stage()
      if (!stage) return false
      kept[at.begun] = performance.now()
      // Burns what the address asks for, to stand in for a slower device
      if (flags.load !== null) while (performance.now() - kept[at.begun] < flags.load) kept[at.stepped] = 0

      // 1. Input
      steer.update(seconds)

      // 2. The one clock in play, held where it is paused or has reached the hold
      const state = store.getState()
      const run = state.run
      const sequence = run ? null : state.sequence
      if (run !== current) begin(run)
      const moving = state.screen !== 'paused'
      // A run waits for the stage to say it is built and drawn: until then it is given no time, so that its
      // first tick is drawn by a stage that has nothing left to build
      const waiting = run !== null && state.ready === null
      if (run) {
        const given = moving && !waiting ? allowed(seconds, run.tick, run.alpha) : 0
        if (given > 0) {
          kept[at.stepped] = performance.now()
          const ticks = run.advance(given, steer.intent)
          if (ticks > 0 && kept[at.frames] >= warmUp) {
            const each = (performance.now() - kept[at.stepped]) / ticks
            kept[at.stepSum] += each * ticks
            kept[at.stepCount] += ticks
            if (each > kept[at.stepWorst]) kept[at.stepWorst] = each
          }
        }
        view.tick = run.tick
        view.alpha = run.alpha
      } else if (sequence) {
        const given = moving ? allowed(seconds, sequence.tick, sequence.alpha) : 0
        if (given > 0) sequence.advance(given)
        view.tick = sequence.tick
        view.alpha = sequence.alpha
      } else {
        const given = moving ? allowed(seconds, kept[at.ownTick], own.alpha) : 0
        kept[at.ownTick] += own.take(given, ownSteps)
        view.tick = kept[at.ownTick]
        view.alpha = own.alpha
      }
      view.run = run
      view.sequence = sequence
      view.seconds = seconds

      // 3. A level's result, handed to the store once
      const result = run ? run.result : null
      const first = run !== null && result !== null && taken !== run
      if (first) {
        taken = run
        owed = result
        queueMicrotask(handOver)
      }

      // 4. The stage's render. A frame in which a run waits to be built is neither timed nor counted
      stage.render()
      if (!waiting) {
        if (kept[at.frames] >= warmUp) {
          const took = performance.now() - kept[at.begun]
          kept[at.frameSum] += took
          kept[at.frameCount] += 1
          if (took > kept[at.frameWorst]) kept[at.frameWorst] = took
        }
        kept[at.frames] += 1
      }

      if (run && !waiting) {
        if (first && result) {
          readout.set('result', JSON.stringify({ finished: result.finished, count: result.count, stars: result.stars, ticks: result.ticks }))
          write(run, stage)
        }
        if (heldRead !== run && isHeld(run.tick, run.alpha)) {
          heldRead = run
          write(run, stage)
          readout.set('held', 'true')
        }
      }

      // 5. The frame's listeners
      for (let place = 0; place < listeners.length; place++) listeners[place](view)
      return true
    },
    listen(listener) {
      listeners = [...listeners, listener]
      return () => {
        listeners = listeners.filter((one) => one !== listener)
      }
    },
    restaged() {
      heldRead = null
    },
  }
}
