import { createSynth } from '../audio/synth.ts'
import type { Synth } from '../audio/synth.ts'
import { unlockSound } from '../audio/unlock.ts'
import type { SoundPalette } from '../audio/palette.ts'
import { voicing } from '../game/manifest.ts'
import { cueKinds } from '../rules/cues.ts'
import type { CueKind } from '../rules/cues.ts'
import type { Run } from '../rules/run.ts'
import type { Follower } from './host.ts'

// The sound follower: it makes the synth in the page's first press, and from then on reads each frame the cues
// the run in play has queued since the last, and sounds them by the look's palette over the plain one. A level's
// place sets the pitch and the tempo, and the tempo follows the run's pace. Before the first press there is no
// context and so no sound, and cues queued before it are passed over, never sounded late.
//
// It writes data-sound: whether the context is running, and how many sounds each kind of cue has sounded, by
// its name. It is written at events and never in every frame: as the context's state changes, as a kind of cue
// sounds for the first time, and as the screen turns to a result or a pause, each time with the counts as they
// then stand. Between those, the counts it shows are the ones it last wrote
export const sound: Follower = (host) => {
  const { store, readout } = host
  let synth: Synth | null = null
  // The run whose cues are read, the place in its log read up to, and its level's own pitch and tempo
  let run: Run | null = null
  let place = 0
  let pitch = 1
  let tempo = 1
  // What the store holds of sound, followed as it changes: the palette in hand, and whether the player wants it
  let palette: SoundPalette | null = store.getState().sound
  let wanted = store.getState().settings.sound
  // Whether a kind of cue sounded for the first time in the frame in hand
  let changed = false

  const write = (): void => {
    const voices: Record<string, number> = {}
    if (synth) for (let kind = 0; kind < cueKinds.length; kind++) if (synth.sounded[kind] > 0) voices[cueKinds[kind]] = synth.sounded[kind]
    readout.set('sound', JSON.stringify({ running: synth?.context.state === 'running', voices }))
  }

  // Made once, so that a frame's reading makes nothing
  const each = (kind: CueKind): void => {
    if (synth?.play(kind, palette) && synth.sounded[cueKinds.indexOf(kind)] === 1) changed = true
  }

  const unsubscribe = store.subscribe((state, previous) => {
    palette = state.sound
    wanted = state.settings.sound
    if (state.screen !== previous.screen && (state.screen === 'result' || state.screen === 'paused')) write()
  })
  const stopUnlock = unlockSound((context) => {
    synth = createSynth(context)
    context.addEventListener('statechange', write)
    write()
  })
  const stopFrames = host.onFrame((view) => {
    if (view.run !== run) {
      run = view.run
      place = 0
      if (run) ({ pitch, tempo } = voicing(host.game, run.level))
    }
    if (!run) return
    // Without the synth, or with sound off, the cues are passed over
    if (!synth || !wanted) {
      place = run.cues.head
      return
    }
    synth.pitch = pitch
    synth.tempo = tempo * run.pace
    place = run.cues.read(place, each)
    if (changed) {
      changed = false
      write()
    }
  })

  write()
  return () => {
    stopFrames()
    stopUnlock()
    unsubscribe()
    synth?.dispose()
    synth = null
  }
}
