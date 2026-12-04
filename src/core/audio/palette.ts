import type { CueKind } from '../rules/cues.ts'
import type { SpecOf } from '../rules/kind.ts'
import type { voices } from './registry.ts'

// One sound of a palette: a voice by its id, with that voice's own data beside it, and how this sound differs
// from the voice as it stands
export type Sound = SpecOf<typeof voices> & {
  // A factor on the voice's own pitch, 1 when left out
  readonly pitch?: number
  // A factor on its loudness, 1 when left out
  readonly gain?: number
}

// A sound palette says what each kind of cue sounds like. A cue it leaves out is silent
export type SoundPalette = Readonly<Partial<Record<CueKind, Sound>>>

// A look's sound file exports what this returns, so that a cue or a voice there is none of is refused
export function defineSound(palette: SoundPalette): SoundPalette {
  return palette
}

// The plain palette, which sounds wherever a look gives no sound of its own, and under the cues a look's palette
// leaves out. A tone is what adds to the mass, a kill, a star or the finish, the star highest; a sweep is a loss,
// pitched low, or a warning, a shield, the turn or critical mass, pitched high; and noise is what merely happens
export const plainSound: SoundPalette = defineSound({
  gate: { kind: 'tone', pitch: 1.5 },
  pickup: { kind: 'tone', pitch: 2, gain: 0.4 },
  loss: { kind: 'sweep', pitch: 0.75 },
  shot: { kind: 'noise', pitch: 2, gain: 0.2 },
  hit: { kind: 'noise', gain: 0.3 },
  kill: { kind: 'tone', pitch: 1.25, gain: 0.5 },
  break: { kind: 'noise', pitch: 0.5, gain: 0.8 },
  collapse: { kind: 'noise', pitch: 0.25 },
  warn: { kind: 'sweep', pitch: 1.5, gain: 0.6 },
  strike: { kind: 'noise', pitch: 0.4 },
  shield: { kind: 'sweep', pitch: 2, gain: 0.6 },
  turn: { kind: 'sweep', pitch: 1.25, gain: 0.7 },
  star: { kind: 'tone', pitch: 3, gain: 0.8 },
  critical: { kind: 'sweep', pitch: 3 },
  finish: { kind: 'tone', pitch: 2 },
  lost: { kind: 'sweep', pitch: 0.5 },
})
