// Not built yet.
import type { SequencePlay } from '../game/sequence.ts'
import type { Run } from '../rules/run.ts'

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
