import type { StoreApi } from 'zustand/vanilla'
import type { Manifest } from '../game/manifest.ts'
import { parseProgress } from '../game/progress.ts'
import { createSteer } from '../input/steer.ts'
import type { Steer } from '../input/steer.ts'
import { guessTier } from '../render/quality.ts'
import type { Device } from '../render/quality.ts'
import type { DrawCounts, Stage, StageEvents, StageOptions } from '../render/stage.ts'
import { kinds } from '../rules/registry.ts'
import { pageFlags } from './flags.ts'
import type { Flags } from './flags.ts'
import { createFrame } from './frame.ts'
import type { FrameView } from './frame.ts'
import { governor } from './governor.ts'
import { haptics } from './haptics.ts'
import { harness } from './harness.ts'
import { createLooks } from './looks.ts'
import type { LookLoaders, Looks } from './looks.ts'
import { createReadout, readStore } from './readout.ts'
import { readSettings, stillMotion } from './settings.ts'
import { sound } from './sound.ts'
import { createStorage } from './storage.ts'
import type { Area, GameStorage } from './storage.ts'
import { actionGroups, createGameStore } from './store.ts'
import type { Actions, GameState } from './store.ts'
import { wakeLock } from './wakeLock.ts'

// The host is made once for a page, outside the Canvas, and outlives it: when a lost device remounts the Canvas
// on the other backend, the run in play is still the host's, and goes on from the same tick. It is plain
// TypeScript. It holds the store, the flags, storage, steering and the fixed list of followers, feeds the stage
// what the store holds as that changes, and runs the one frame

// What a page hands over: a game, the loaders of its looks by the keys its levels name, and the site's prefix
// for storage
export interface HostOptions {
  readonly game: Manifest
  readonly looks?: LookLoaders
  readonly site: string
}

// What a headless check reads of the page: attributes on the stage's wrapper, each written at an event by the
// file that owns its value
export interface Readout {
  // Writes one, by its name without the prefix every one of them has
  set(name: string, value: string | number): void
  // The stage's wrapper, once it is on the page: what was set before then is written to it
  attach(wrapper: HTMLElement): () => void
}

export interface Host {
  readonly game: Manifest
  readonly store: StoreApi<GameState>
  readonly actions: Actions
  readonly flags: Flags
  readonly storage: GameStorage
  readonly looks: Looks
  readonly readout: Readout
  readonly steer: Steer
  // What the stage is made with
  readonly stageEvents: StageEvents
  // The stage the Canvas has made, with the way to lose its device
  attach(stage: Stage, device: { lose(): void }): void
  // Called as the Canvas goes, and at once when its device is lost
  detach(stage: Stage): void
  // Asks the Canvas attached to lose its device, as a check does
  lose(): void
  // The one frame: input, the one clock in play, a level's result to the store once, the stage's render, then
  // the listeners. It gives false, and moves no clock, while no stage is attached
  frame(seconds: number): boolean
  // What the attached stage counts, or false while none is attached
  counts(out: DrawCounts): boolean
  // Listens to every frame, after it is drawn, and gives the way to stop. A listener writes to the page from
  // what it is handed, and sets no state
  onFrame(listener: (view: FrameView) => void): () => void
}

// A follower is a plain module the host starts once, which then listens by itself: to the store, to the frames,
// to the run's cues. It gives the way to stop it
export type Follower = (host: Host) => () => void

// The fixed list of followers, a file each
export const followers: readonly Follower[] = [sound, haptics, governor, wakeLock, harness]

// The browser's storage where it lets the page have it: reading it at all throws in a browser that keeps nothing
function browserArea(): Area | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

// What the first guess at a tier reads of the device, each as the page finds it and 0 where it cannot
function deviceOf(): Device {
  const memory = 'deviceMemory' in navigator && typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : 0
  return {
    cores: navigator.hardwareConcurrency || 0,
    memory,
    pixels: Math.round(screen.width * screen.height * devicePixelRatio * devicePixelRatio),
    touch: matchMedia('(pointer: coarse)').matches,
    webgpu: 'gpu' in navigator,
  }
}

// The tick of the clock in play, as the store holds it, or -1 where neither a run nor a sequence is in play
const tickOf = (state: GameState): number => (state.run ? state.run.tick : state.sequence ? state.sequence.tick : -1)

export const createHost: (options: HostOptions) => Host = (options) => {
  const { game } = options
  const flags = pageFlags()
  const storage = createStorage(browserArea(), options.site, game.id)
  // Read once, as the page starts: from here they are written as they change, at the event that changes them
  const settings = readSettings(storage.shared('settings'))
  const progress = parseProgress(storage.own('progress').read(), game.journeys, kinds)
  const tier = flags.tier ?? (settings.quality !== 'auto' ? settings.quality : guessTier(deviceOf()))
  const store = createGameStore({ backend: flags.webgl ? 'webgl' : 'auto', tier, progress, settings })
  const readout = createReadout()
  const steer = createSteer()
  const looks = createLooks(flags.fixture ? undefined : options.looks, flags.fixture)

  // Whether the system asks for less motion, followed as it changes
  const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
  let systemStill = motionQuery.matches

  let stage: Stage | null = null
  let device: { lose(): void } | null = null
  // The tick at which a device was lost, until a stage is attached again
  let lostAt = -1

  const stageOptions: StageOptions = { tier, bands: flags.bands, reduceMotion: false, debug: flags.debug, measure: flags.measure, without: flags.without }
  const optionsOf = (state: GameState): StageOptions => {
    stageOptions.tier = state.tier
    stageOptions.reduceMotion = stillMotion(state.settings, flags.motion, systemStill)
    return stageOptions
  }

  const stageEvents: StageEvents = {
    // Told in the stage's render, so the store hears of it once the frame is done
    ready(look) {
      queueMicrotask(() => store.setState({ ready: look }))
    },
    failed(part, error) {
      console.warn(`The look's ${part} could not be built, and is drawn plain:`, error)
    },
  }

  // Made once the host is, since each group is made for it
  let actions: Actions | null = null
  const frame = createFrame({ store, steer, readout, flags, stage: () => stage, finish: (result) => host.actions.finish(result) })

  const host: Host = {
    game,
    store,
    get actions() {
      if (!actions) throw new Error('The actions are asked for before they are made.')
      return actions
    },
    flags,
    storage,
    looks,
    readout,
    steer,
    stageEvents,
    attach(given, lose) {
      stage = given
      device = lose
      const state = store.getState()
      given.setOptions(optionsOf(state))
      given.setRun(state.run)
      given.setSequence(state.sequence)
      given.setLook(state.look, state.variant)
      frame.restaged()
      if (lostAt >= 0) {
        readout.set('resumed-tick', tickOf(state))
        lostAt = -1
      }
    },
    detach(given) {
      if (stage !== given) return
      stage = null
      device = null
    },
    lose() {
      device?.lose()
    },
    frame: (seconds) => frame.run(seconds),
    counts(out) {
      if (!stage) return false
      stage.counts(out)
      return true
    },
    onFrame: (listener) => frame.listen(listener),
  }

  // The action groups, each made for the host, and every action of theirs on the host's one object
  const groups = [actionGroups.travel(host), actionGroups.level(host), actionGroups.play(host)] as const
  actions = { ...groups[0].actions, ...groups[1].actions, ...groups[2].actions }

  // What the store holds is handed to the stage as it changes, and the stage takes it up at its next frame
  store.subscribe((state, previous) => {
    // A lost device asks for the fallback: the stage on the lost one is let go at once, and the run goes on from
    // where it was on the stage the new Canvas makes
    if (state.backend !== previous.backend && stage) {
      lostAt = tickOf(state)
      readout.set('lost-tick', lostAt)
      host.detach(stage)
    }
    if (!stage) return
    if (state.run !== previous.run) stage.setRun(state.run)
    if (state.sequence !== previous.sequence) stage.setSequence(state.sequence)
    if (state.look !== previous.look || state.variant !== previous.variant) stage.setLook(state.look, state.variant)
    if (state.tier !== previous.tier || state.settings !== previous.settings) stage.setOptions(optionsOf(state))
  })
  motionQuery.addEventListener('change', (event) => {
    systemStill = event.matches
    stage?.setOptions(optionsOf(store.getState()))
  })

  readStore(store, readout)
  for (const follower of followers) follower(host)
  // The page's first screen: the groups are asked in turn, and the first that takes it shows it
  for (const group of groups) if (group.enter?.(flags)) break
  return host
}

// The host for a page: the core's own small game in place of the page's where the address asks for it, loaded
// only then
export async function openHost(options: HostOptions): Promise<Host> {
  const game = pageFlags().fixture ? (await import('../game/fixture.ts')).fixtureGame : options.game
  return createHost({ ...options, game })
}
