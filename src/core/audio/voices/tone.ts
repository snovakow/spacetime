import type { Voice } from './voice.ts'

// A tone: one oscillator, struck and let fade, for what adds to the mass, a kill, a star and the finish

export interface ToneSpec {
  // The oscillator's wave, a triangle where a sound leaves it out
  readonly wave?: OscillatorType
}

export interface ToneNumbers {
  // Its pitch in hertz, before a sound's and a level's factors
  readonly frequency: number
  // How long it sounds at the game's own tempo, in seconds, and how long it takes to reach its loudest
  readonly length: number
  readonly attack: number
  // Its loudest, on a scale where 1 is the synth's whole
  readonly level: number
}

// The level a fade ends at: a ramp of this kind can never reach nothing itself
const silent = 1e-4

export const tone: Voice<ToneSpec, ToneNumbers> = {
  built: true,
  tuning: { frequency: 440, length: 0.22, attack: 0.006, level: 0.22 },
  sound(to, at, pitch, gain, tempo, spec, numbers) {
    const context = to.context
    const length = numbers.length / tempo
    const oscillator = context.createOscillator()
    oscillator.type = spec.wave ?? 'triangle'
    oscillator.frequency.value = numbers.frequency * pitch
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(Math.max(silent, numbers.level * gain), at + numbers.attack)
    envelope.gain.exponentialRampToValueAtTime(silent, at + length)
    oscillator.connect(envelope).connect(to)
    // Let go of the way to the synth once it has ended, so that nothing of the sound is kept
    oscillator.onended = () => envelope.disconnect()
    oscillator.start(at)
    oscillator.stop(at + length)
    return length
  },
}
