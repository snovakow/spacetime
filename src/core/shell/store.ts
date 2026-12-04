import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'
import type { SoundPalette } from '../audio/palette.ts'
import type { Progress } from '../game/progress.ts'
import type { SequencePlay } from '../game/sequence.ts'
import type { Look } from '../render/look.ts'
import type { Tier } from '../render/quality.ts'
import type { Run } from '../rules/run.ts'
import { level } from './actions/level.ts'
import type { LevelActions } from './actions/level.ts'
import { play } from './actions/play.ts'
import type { PlayActions } from './actions/play.ts'
import { travel } from './actions/travel.ts'
import type { TravelActions } from './actions/travel.ts'
import type { Flags } from './flags.ts'
import type { Host } from './host.ts'
import type { Settings } from './settings.ts'

// The one store, in one shape for every game: what the page is showing, and what is in play by reference. It
// holds nothing that changes in a frame: the count, the place along the strip, the pace and the dials are
// written to the page from a frame's listener, never through here

export type Screen = 'title' | 'map' | 'card' | 'playing' | 'paused' | 'result' | 'passage' | 'ending'

export interface GameState {
  screen: Screen
  // The idea whose map is shown, and the journey and the level in hand, each by its id in the game
  idea: string | null
  journey: string | null
  level: string | null
  // What is in play, pointed to and never copied: a run steps itself, and nothing is set here for a step
  run: Run | null
  sequence: SequencePlay | null
  // The look in hand once it is loaded, with the variant of it that is drawn and its own sound palette. A null
  // look is drawn plain, and a null palette sounds plain
  look: Look | null
  variant: string | null
  sound: SoundPalette | null
  // The id of the look the stage has built and drawn once, or 'plain', and null until it has: a sequence starts
  // once this is the look in hand
  ready: string | null
  // What the renderer is asked to start on, which is the Canvas's key: a lost device sets 'webgl'
  backend: 'auto' | 'webgl'
  tier: Tier
  // What the renderer started on, and null until it has
  drawing: 'webgpu' | 'webgl' | null
  progress: Progress
  settings: Settings
}

// One of the groups the store's actions come in: its actions, and whether it takes the page's first screen. The
// groups are asked that in turn as the page starts, each reading the flags of the page's address, and the first
// to say it did has shown its screen
export interface ActionGroup<A> {
  readonly actions: A
  enter?(flags: Flags): boolean
}

// A group is made for the host, through which it reaches the store, the game and every other action
export type MakeActions<A> = (host: Host) => ActionGroup<A>

// Every action there is, as the page calls them
export interface Actions extends PlayActions, LevelActions, TravelActions {}

// The fixed list of the groups, a file each, in the order they are asked for the page's first screen: travel
// between levels, a level's own screens, and play
export const actionGroups = { travel, level, play }

// The store as a page starts: on the title, with nothing in play
export function createGameStore(first: Pick<GameState, 'backend' | 'tier' | 'progress' | 'settings'>): StoreApi<GameState> {
  return createStore<GameState>(() => ({
    screen: 'title',
    idea: null,
    journey: null,
    level: null,
    run: null,
    sequence: null,
    look: null,
    variant: null,
    sound: null,
    ready: null,
    drawing: null,
    ...first,
  }))
}
