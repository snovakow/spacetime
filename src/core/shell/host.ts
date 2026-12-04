// Not built yet.
import type { StoreApi } from 'zustand/vanilla'
import type { Manifest } from '../game/manifest.ts'
import type { Steer } from '../input/steer.ts'
import type { DrawCounts, Stage, StageEvents } from '../render/stage.ts'
import type { Flags } from './flags.ts'
import type { FrameView } from './frame.ts'
import { governor } from './governor.ts'
import { haptics } from './haptics.ts'
import { harness } from './harness.ts'
import type { LookLoaders, Looks } from './looks.ts'
import { sound } from './sound.ts'
import type { GameStorage } from './storage.ts'
import type { Actions, GameState } from './store.ts'
import { wakeLock } from './wakeLock.ts'

// The host is made once for a page, outside the Canvas, and outlives it: when a lost device remounts the Canvas
// on the other backend, the run in play is still the host's, and goes on from the same tick. It is plain
// TypeScript. This file holds what the host is and its fixed list of followers; making it comes with the page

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

export const createHost: (options: HostOptions) => Host = () => {
  throw new Error('The host is not built yet.')
}
