import { uniform } from 'three/tsl'
import { Vector2 } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { cueKinds } from '../../rules/cues.ts'
import type { CueKind } from '../../rules/cues.ts'
import type { PlayView } from '../look.ts'

// The view of what is in play as uniforms, one for each number of the view a look reads, so that a shader and a
// part's own code read the same run at the same instant. The stage writes them before the drawers draw, and a
// look only reads them
export interface PlayNodes {
  // The game's clock for what is drawn, and how far the frame is past its last step
  readonly tick: Node<'float'>
  readonly alpha: Node<'float'>
  // The world's own seconds at the instant drawn, which the pace scales
  readonly time: Node<'float'>
  readonly pace: Node<'float'>
  readonly count: Node<'float'>
  readonly progress: Node<'float'>
  // The mass's centre as it is drawn: s and x on the strip, its last place and this one already mixed
  readonly centre: Node<'vec2'>
  // How far along the strip is seen, a length too great to matter where sight has no end
  readonly sight: Node<'float'>
  readonly shield: Node<'float'>
  readonly spread: Node<'float'>
  readonly flow: Node<'float'>
  // 1, or -1 once a run back has turned
  readonly heading: Node<'float'>
  // 0 to 1: what the flash rule allows at this instant
  readonly flash: Node<'float'>
  // Ticks since a kind of cue last fired, a count too great to matter before it has
  since(kind: CueKind): Node<'float'>
}

// What stands in a shader for a length or a count with no end, which a float holds exactly enough
export const farOff = 1e9

// The uniforms, with the way the stage writes them
export interface PlayUniforms {
  readonly nodes: PlayNodes
  // Copies the view into the uniforms. It makes nothing
  write(view: PlayView): void
}

export function createPlayNodes(): PlayUniforms {
  const tick = uniform(0)
  const alpha = uniform(0)
  const time = uniform(0)
  const pace = uniform(1)
  const count = uniform(0)
  const progress = uniform(0)
  const centre = uniform(new Vector2())
  const sight = uniform(farOff)
  const shield = uniform(0)
  const spread = uniform(1)
  const flow = uniform(1)
  const heading = uniform(1)
  const flash = uniform(0)
  const since = cueKinds.map(() => uniform(farOff))

  return {
    nodes: { tick, alpha, time, pace, count, progress, centre, sight, shield, spread, flow, heading, flash, since: (kind) => since[cueKinds.indexOf(kind)] },
    write(view) {
      tick.value = view.tick
      alpha.value = view.alpha
      time.value = view.time
      pace.value = view.pace
      count.value = view.count
      progress.value = view.progress
      const at = view.centre
      centre.value.set(at.lastS + (at.s - at.lastS) * view.alpha, at.lastX + (at.x - at.lastX) * view.alpha)
      sight.value = Math.min(view.sight, farOff)
      shield.value = view.shield
      spread.value = view.spread
      flow.value = view.flow
      heading.value = view.heading
      flash.value = view.flash
      for (let kind = 0; kind < since.length; kind++) since[kind].value = Math.min(view.since(cueKinds[kind]), farOff)
    },
  }
}
