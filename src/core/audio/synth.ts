import { cueKinds } from '../rules/cues.ts'
import type { CueKind } from '../rules/cues.ts'
import type { Stub } from '../rules/kind.ts'
import { createLimit } from './limit.ts'
import type { SoundPalette } from './palette.ts'
import { plainSound } from './palette.ts'
import { voices } from './registry.ts'
import type { VoiceId } from './registry.ts'
import type { Voice } from './voices/voice.ts'

// The synth sounds cues on a context it is handed: each by the palette in hand, or by the plain palette under
// what that leaves out, through one voice of the three, under the limit's cap and throttle. It is made once the
// context is, which is in the first press, so nothing sounds before one

export interface Synth {
  readonly context: BaseAudioContext
  // A factor on the pitch of every voice, from the level's place, and how fast the game runs, from the level's
  // place and the run's pace; each 1 where neutral
  pitch: number
  tempo: number
  // How many sounds each kind of cue has sounded, in the order of the kinds of cue
  readonly sounded: Uint32Array
  // Sounds a kind of cue now, by a palette or the plain one, and says whether it sounded: a cue neither palette
  // gives, a voice not built, and one the limit holds back are not heard
  play(cue: CueKind, palette: SoundPalette | null): boolean
  // Lets go of the synth's way to the speakers
  dispose(): void
}

// The whole of the synth's loudness, below which every voice's own level sits, so that the cap's twelve at once
// stay under clipping
const level = 0.5

// Each voice by its id, as the synth calls it: every one takes the data of a sound of the palette it was found by
const table: Readonly<Record<VoiceId, Voice<object, object> | Stub>> = voices

export function createSynth(context: BaseAudioContext): Synth {
  const out = context.createGain()
  out.gain.value = level
  out.connect(context.destination)
  const limit = createLimit()
  const sounded = new Uint32Array(cueKinds.length)
  const synth: Synth = {
    context,
    pitch: 1,
    tempo: 1,
    sounded,
    play(cue, palette) {
      const sound = palette?.[cue] ?? plainSound[cue]
      if (!sound) return false
      const voice = table[sound.kind]
      if (!voice.built) return false
      const now = context.currentTime
      if (!limit.admits(cue, now)) return false
      const lasts = voice.sound(out, now, synth.pitch * (sound.pitch ?? 1), sound.gain ?? 1, synth.tempo, sound, voice.tuning)
      limit.started(cue, now, lasts)
      sounded[cueKinds.indexOf(cue)] += 1
      return true
    },
    dispose() {
      out.disconnect()
    },
  }
  return synth
}
