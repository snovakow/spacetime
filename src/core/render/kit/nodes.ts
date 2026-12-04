// Not built yet.
import type { Node } from 'three/webgpu'
import type { CueKind } from '../../rules/cues.ts'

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
