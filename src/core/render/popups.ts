import { tickLength } from '../rules/clock.ts'
import type { CueKind, CueLog } from '../rules/cues.ts'
import type { World } from '../rules/world.ts'
import type { MakeDrawer } from './drawer.ts'
import { toneOf } from './labels.ts'
import type { Label } from './labels.ts'

// A popup lifts what was just gained or lost over the mass: the taken gate's own label, or the number a loss
// took. Each is one of the labels' own, written when its cue is read and placed by the time since, so a held
// tick always draws one picture. A popup keeps over the mass as the mass moves on, since the place its cue fell
// is soon out of the picture

// How many gates' popups rise at once. One more is kept for losses: the losses of a fight come every tick, and
// add up in the one popup for as long as they keep coming
const gateRoom = 4
// The ticks a popup lasts, and the share of them after which it fades
const life = Math.round(0.9 / tickLength)
const fadeFrom = 0.55
// A loss within this many ticks of the last adds to the popup that is up
const gather = Math.round(0.4 / tickLength)
// Where a popup rises: from this height over the strip, by this much, and this far across from the mass's
// centre, a gain to its right and a loss to its left. And a factor on its size
const rise = { from: 2.5, by: 1.4, across: 1.2, scale: 1.15 }

export const popups: MakeDrawer = (context) => {
  const play = context.play
  let world: World | null = null
  let cues: CueLog | null = null
  // The labels: the gates' first, then the losses' one
  let labels: Label[] = []
  // The tick each popup's cue fell in, or one before any where it is not up
  const born = new Int32Array(gateRoom + 1).fill(-1)
  const up = new Uint8Array(gateRoom + 1)
  // The run's cues are read on from here, the next of the gates' popups to use, and what the losses' popup
  // has gathered
  let heard = 0
  let next = 0
  let lost = 0

  // A cue of the run. A gate's popup says what the gate's own label says, found by where the cue fell; a loss
  // adds to the popup that is up, or starts it anew. A cue whose popup would be over by now raises none
  const hear = (kind: CueKind, s: number, x: number, amount: number, tick: number): void => {
    if (!world || (kind !== 'gate' && kind !== 'loss') || play.tick - 1 - tick > life) return
    if (kind === 'gate') {
      const gates = world.gates
      let nearest = -1
      let gap = Infinity
      for (let place = 0; place < gates.length; place++) {
        const off = Math.abs(gates[place].s - s) + Math.abs(gates[place].x - x)
        if (off < gap) {
          gap = off
          nearest = place
        }
      }
      if (nearest < 0) return
      const text = gates[nearest].label
      labels[next].word(text, toneOf(text))
      born[next] = tick
      up[next] = 1
      next = (next + 1) % gateRoom
      return
    }
    lost = up[gateRoom] === 1 && tick - born[gateRoom] <= gather ? lost + amount : amount
    labels[gateRoom].number(-lost, 'loss')
    born[gateRoom] = tick
    up[gateRoom] = 1
  }

  function clear(): void {
    for (const label of labels) label.free()
    labels = []
    world = null
    cues = null
    born.fill(-1)
    up.fill(0)
    heard = 0
    next = 0
    lost = 0
  }

  return {
    take(taken) {
      // Every popup is raised anew from the run's own log, as the sparks are
      clear()
      const run = taken.run
      if (!run) return
      world = run.world
      cues = run.cues
      labels = Array.from({ length: gateRoom + 1 }, () => context.drawers.labels.add())
    },
    draw(frame) {
      if (!cues) return
      if (frame.stepped) heard = cues.read(heard, hear)
      // The instant drawn lies between the last two ticks, and a cue fell at the first of them
      const drawn = play.tick - 1 + play.alpha
      const centre = play.centre
      for (let place = 0; place <= gateRoom; place++) {
        if (up[place] === 0) continue
        const through = (drawn - born[place]) / life
        if (through >= 1) {
          up[place] = 0
          labels[place].show(0)
          continue
        }
        const left = 1 - Math.max(0, through)
        const side = place === gateRoom ? -rise.across : rise.across
        labels[place].place(centre.lastS + (centre.s - centre.lastS) * play.alpha, centre.lastX + (centre.x - centre.lastX) * play.alpha + side, rise.from + rise.by * (1 - left * left))
        labels[place].show(through < fadeFrom ? 1 : (1 - through) / (1 - fadeFrom), rise.scale)
      }
    },
    dispose: clear,
  }
}
