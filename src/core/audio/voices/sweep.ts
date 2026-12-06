import type { Voice } from './voice.ts'

// A sweep: one oscillator whose pitch glides as it fades, for a loss, a warning, a shield, the turn and critical
// mass, told apart by the pitch each starts at

export interface SweepSpec {
  // The factor its pitch glides to by its end, its own glide where a sound leaves it out: under 1 it falls, over
  // 1 it rises
  readonly glide?: number
}

export interface SweepNumbers {
  readonly frequency: number
  readonly glide: number
  readonly length: number
  readonly attack: number
  readonly level: number
}

const silent = 1e-4

export const sweep: Voice<SweepSpec, SweepNumbers> = {
  built: true,
  tuning: { frequency: 330, glide: 0.5, length: 0.32, attack: 0.01, level: 0.2 },
  sound(to, at, pitch, gain, tempo, spec, numbers) {
    const context = to.context
    const length = numbers.length / tempo
    const from = numbers.frequency * pitch
    const oscillator = context.createOscillator()
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(from, at)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, from * (spec.glide ?? numbers.glide)), at + length)
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(Math.max(silent, numbers.level * gain), at + numbers.attack)
    envelope.gain.exponentialRampToValueAtTime(silent, at + length)
    oscillator.connect(envelope).connect(to)
    oscillator.onended = () => envelope.disconnect()
    oscillator.start(at)
    oscillator.stop(at + length)
    return length
  },
}
