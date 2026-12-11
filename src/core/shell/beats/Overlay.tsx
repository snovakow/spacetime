import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useStore } from 'zustand'
import type { BeatKind } from '../../game/beats/beat.ts'
import { beats } from '../../game/registry.ts'
import type { Beat, SequencePlay } from '../../game/sequence.ts'
import { lengthOf } from '../../game/sequence.ts'
import type { Tableau } from '../../game/tableau.ts'
import { emptyCounts } from '../../render/stage.ts'
import { tickLength } from '../../rules/clock.ts'
import type { Host } from '../host.ts'
import { beatViews } from '../registry.tsx'
import './beats.css'

// The page over the stage while a passage or an ending plays: the views of the beats of the step in play, drawn
// from the sequence's one timeline, and the press that skips it. A press skips a passage at any time, and an
// ending once it has been shown in full: the travel actions say which. A press on a held step ends the sequence,
// since it has then been shown in full. A sequence that has played out is handed back to the travel actions
// once the frame is done.
//
// It writes data-sequence-step and data-sequence-tick: which step is playing and the sequence's tick, as the
// sequence begins, as each step begins, at a hold and as it ends, never in every frame. At a hold and as it ends
// it also writes data-flashes and data-shake from what the stage counts, which the one frame writes for a run
// alone

// What is still owed of a hold, in seconds, that counts as none, as the one frame reads it
const reached = 1e-9

const round = (value: number): number => Math.round(value * 1000) / 1000

// Whether a step has a beat that is drawn on the page
function hasView(play: SequencePlay, step: number): boolean {
  const list = play.steps[step]?.beats
  if (!list) return false
  for (let place = 0; place < list.length; place++) if (beatViews[list[place].kind] !== null) return true
  return false
}

// The step whose views stand on the page: the one in play where it has any, and otherwise the last before it that
// has, which stands as it was at its end. So the counter's ∞ stands over the dark that follows it, until the one
// unit and the words take its place. It follows from the step in play alone, so a hold draws one page however it
// was reached. This is the one place that says which views stand
function standingStep(play: SequencePlay): number {
  for (let step = play.step; step >= 0; step--) if (hasView(play, step)) return step
  return play.step
}

// A beat's kind, where it is built
function kindOf(beat: Beat): BeatKind<unknown> | null {
  const kind = beats[beat.kind]
  return kind.built ? kind : null
}

// The sequence as the views of one step read it: while that step plays, the sequence itself, and once it has
// ended, that step as it stood at its end. A view of a step past its end reads nothing of the mass or the picture,
// so what its beat writes of them is written aside
function standing(play: SequencePlay, step: number): SequencePlay {
  const aside: Tableau = { show: 'none', count: 0, zoom: 0, spread: 1, dim: 0 }
  return {
    get tick() {
      return play.tick
    },
    get alpha() {
      return play.alpha
    },
    get tableau() {
      return play.tableau
    },
    get done() {
      return play.done
    },
    advance: (seconds) => play.advance(seconds),
    skip: () => play.skip(),
    steps: play.steps,
    step,
    get u() {
      return step === play.step ? play.u : 1
    },
    viewOf(beat) {
      if (step === play.step) return play.viewOf(beat)
      const one = play.steps[step]?.beats[beat]
      return one ? (kindOf(one)?.write(one, 1, 0, aside) ?? null) : null
    },
  }
}

export function Overlay({ host }: { host: Host }): ReactElement {
  const play = useStore(host.store, (state) => state.sequence)
  const [shown, setShown] = useState(-1)
  // What a press does for the sequence in hand, while one is
  const pressed = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!play) return () => {}
    const { readout, flags } = host
    const counts = emptyCounts()
    let step = -1
    let standingAt = -1
    let held = false
    let over = false
    // React's state changes once the frame is done, never inside it. What it is handed is kept above and not in
    // the frame's own scope, since a value of each call that a closure took would have every call make a scope
    const show = (): void => setShown(standingAt)
    const end = (): void => host.actions.ended()
    // What the stage counts, at a hold and as the sequence ends
    const counted = (): void => {
      if (!host.counts(counts)) return
      readout.set('flashes', counts.flashes)
      readout.set('shake', round(counts.shake))
    }
    const stop = host.onFrame((view) => {
      if (view.sequence !== play) return
      if (play.step !== step) {
        step = play.step
        readout.set('sequence-step', step)
        readout.set('sequence-tick', play.tick)
      }
      const standingNow = standingStep(play)
      if (standingNow !== standingAt) {
        standingAt = standingNow
        queueMicrotask(show)
      }
      if (!held && flags.at !== null && flags.at - (play.tick + play.alpha) * tickLength <= reached) {
        held = true
        readout.set('sequence-tick', play.tick)
        counted()
      }
      if (play.done && !over) {
        over = true
        readout.set('sequence-step', play.step)
        readout.set('sequence-tick', play.tick)
        counted()
        queueMicrotask(end)
      }
    })
    // Enter or the space bar is a press
    const key = (event: KeyboardEvent): void => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return
      event.preventDefault()
      press()
    }
    const press = (): void => {
      const current = play.steps[play.step]
      if (current && lengthOf(current) === 'hold') host.actions.ended()
      else host.actions.skip()
    }
    window.addEventListener('keydown', key)
    pressed.current = press
    return () => {
      stop()
      window.removeEventListener('keydown', key)
      pressed.current = null
    }
  }, [host, play])

  const step = play && shown >= 0 ? shown : -1
  const stood = useMemo(() => (play && step >= 0 ? standing(play, step) : null), [play, step])
  const list = play && step >= 0 ? (play.steps[step]?.beats ?? []) : []

  return (
    <div className="sequence" onPointerDown={() => pressed.current?.()}>
      {stood &&
        list.map((beat, place) => {
          const View = beatViews[beat.kind]
          return View ? <View key={`${step}.${place}`} host={host} play={stood} beat={place} /> : null
        })}
    </div>
  )
}
