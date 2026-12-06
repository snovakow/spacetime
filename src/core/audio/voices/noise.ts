import type { Voice } from './voice.ts'

// Noise: a burst of it through a band of pitch, for what merely happens: a shot, a hit, a break, a collapse and a
// strike

export interface NoiseSpec {
  // How narrow the band is, its own where a sound leaves it out: higher is nearer a pitch
  readonly band?: number
}

export interface NoiseNumbers {
  // The band's middle, in hertz, before a sound's and a level's factors
  readonly frequency: number
  readonly band: number
  readonly length: number
  readonly level: number
}

const silent = 1e-4
// The noise lasts a second and loops, and each sound starts it at a place of its own, so that two sounds of it
// are not the same sound
const seconds = 1

// One noise for each context, made at its first sound and shared by every sound after it
const noises = new WeakMap<BaseAudioContext, AudioBuffer>()
function noiseOf(context: BaseAudioContext): AudioBuffer {
  const held = noises.get(context)
  if (held) return held
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * seconds), context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let sample = 0; sample < samples.length; sample++) samples[sample] = Math.random() * 2 - 1
  noises.set(context, buffer)
  return buffer
}

export const noise: Voice<NoiseSpec, NoiseNumbers> = {
  built: true,
  tuning: { frequency: 1200, band: 1.2, length: 0.14, level: 0.35 },
  sound(to, at, pitch, gain, tempo, spec, numbers) {
    const context = to.context
    const length = numbers.length / tempo
    const source = context.createBufferSource()
    source.buffer = noiseOf(context)
    source.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = numbers.frequency * pitch
    filter.Q.value = spec.band ?? numbers.band
    const envelope = context.createGain()
    envelope.gain.setValueAtTime(Math.max(silent, numbers.level * gain), at)
    envelope.gain.exponentialRampToValueAtTime(silent, at + length)
    source.connect(filter).connect(envelope).connect(to)
    source.onended = () => envelope.disconnect()
    source.start(at, Math.random() * seconds)
    source.stop(at + length)
    return length
  },
}
