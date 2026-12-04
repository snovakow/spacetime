import { noise } from './voices/noise.ts'
import { sweep } from './voices/sweep.ts'
import { tone } from './voices/tone.ts'

// The voices, a line for each. This is the only file that imports a voice: a palette names one by its id, and
// the synth finds it here
export const voices = { tone, noise, sweep }

export type VoiceId = keyof typeof voices
