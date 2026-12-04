// A cue is a note the rules leave of something that happened, for sound and drawing to answer. The rules queue
// cues and never call who answers them: each consumer reads on from its own place in the one log

// Every kind of cue. A gate that raises the count queues gate, and one that leaves it as it is queues gate with
// no amount; one that lowers it queues loss with what it took, so every consumer tells the two apart
export const cueKinds = [
  'gate', 'pickup', 'loss', 'shot', 'hit', 'kill', 'break', 'collapse',
  'warn', 'strike', 'shield', 'turn', 'star', 'critical', 'finish', 'lost',
] as const

export type CueKind = (typeof cueKinds)[number]

// What a consumer reads
export interface CueLog {
  // The cues queued since the run began
  readonly head: number
  // The ring's length: a consumer that falls further behind than this misses the oldest
  readonly size: number
  // Hands over each cue from a consumer's place on, oldest first, and gives its new place. tick is the world's
  // tick the cue was queued in
  read(from: number, each: (kind: CueKind, s: number, x: number, amount: number, tick: number) => void): number
}

// What the rules write to
export interface CueWriter {
  cue(kind: CueKind, s: number, x: number, amount: number): void
}

export interface Cues extends CueLog, CueWriter {}

// Enough for the busiest ticks of a horde between two reads of the slowest consumer
const ringSize = 1024

// A run's log: a ring, so that nothing is made while a level plays. Each cue is marked with the tick of the
// clock the log is made for, which is the run's world
export function createCues(clock: { readonly tick: number }, size: number = ringSize): Cues {
  const kinds = new Uint8Array(size)
  const s = new Float32Array(size)
  const x = new Float32Array(size)
  const amounts = new Float32Array(size)
  const ticks = new Uint32Array(size)
  let head = 0
  return {
    get head() {
      return head
    },
    size,
    cue(kind, alongS, acrossX, amount) {
      const at = head % size
      kinds[at] = cueKinds.indexOf(kind)
      s[at] = alongS
      x[at] = acrossX
      amounts[at] = amount
      ticks[at] = clock.tick
      head += 1
    },
    read(from, each) {
      for (let cue = Math.max(from, head - size, 0); cue < head; cue++) {
        const at = cue % size
        each(cueKinds[kinds[at]], s[at], x[at], amounts[at], ticks[at])
      }
      return head
    },
  }
}
