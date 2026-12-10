import type { ReactElement } from 'react'
import type { Idea } from '../game/manifest.ts'
import type { BeatId, MapId } from '../game/registry.ts'
import type { SequencePlay } from '../game/sequence.ts'
import { Counter } from './beats/Counter.tsx'
import { Frames } from './beats/Frames.tsx'
import { Regear } from './beats/Regear.tsx'
import { Words } from './beats/Words.tsx'
import type { Host } from './host.ts'
import { Ladders } from './maps/Ladders.tsx'
import { Timeline } from './maps/Timeline.tsx'

// The views of the game layer's kinds, by the same ids as its registry: what a beat draws on the page over the
// stage while its step plays, and how a kind of map is drawn. This is the only file that imports one

// A beat's 2D view, handed the sequence in play and the place of its beat in the step
export type BeatView = (props: { host: Host; play: SequencePlay; beat: number }) => ReactElement | null
// A kind of map's view, handed the idea it shows
export type MapViewKind = (props: { host: Host; idea: Idea }) => ReactElement | null

// A beat the stage alone draws, through the tableau, has no view
export const beatViews = { fuse: null, pullback: Frames, count: Counter, regear: Regear, thin: null, dark: null, one: null, words: Words } satisfies Record<BeatId, BeatView | null>
export const mapViews = { timeline: Timeline, ladders: Ladders } satisfies Record<MapId, MapViewKind>
