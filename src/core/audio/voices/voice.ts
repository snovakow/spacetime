import type { Built } from '../../rules/kind.ts'

// What a voice is: one way of making a sound from oscillators and noise. S is the data a sound of a palette gives
// it beside its id, and N its own numbers
export interface Voice<S = {}, N extends object = {}> extends Built<S, N> {
  // Starts one sound into the node it is handed, at a time on that node's own context's clock, and gives the
  // seconds the sound lasts. Whatever it makes stops by itself at that end, so nothing is kept of a sound once
  // it is started. pitch is a factor on the voice's own pitch and gain one on its loudness, each 1 when neutral;
  // tempo is how fast the game runs, 1 when neutral, by which a voice shortens what it plays
  sound(to: AudioNode, at: number, pitch: number, gain: number, tempo: number, spec: S, numbers: N): number
}
