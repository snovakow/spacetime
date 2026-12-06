import type { Camera, Light, Scene, WebGPURenderer } from 'three/webgpu'
import type { SequencePlay } from '../game/sequence.ts'
import type { Run } from '../rules/run.ts'
import type { PlayNodes } from './kit/nodes.ts'
import type { Labels } from './labels.ts'
import type { Look, LookContext, PlayView } from './look.ts'
import type { DrawCounts, StageEvents, StageOptions } from './stage.ts'

// The stage is a fixed list of drawers, each a plain module that draws one thing: the scene, the crowd, the
// gates. Every entry of the list has one shape, so the list lands whole with a stub behind each drawer not built
// yet, and the work that builds a drawer fills its own file and edits neither the list nor the stage

// What the stage was last handed, taken up at the start of a frame: two writes in a row draw nothing in between
export interface Taken {
  readonly run: Run | null
  // Drawn while no run is
  readonly sequence: SequencePlay | null
  // null draws plain
  readonly look: Look | null
  readonly variant: string | null
  readonly options: StageOptions
}

// The instant a frame draws: the tick of the clock in play, how far past it, and whether a step was taken since
// the last frame, at which a drawer writes anew what it holds of the rules' arrays
export interface Frame {
  readonly tick: number
  readonly alpha: number
  readonly stepped: boolean
}

export interface Drawer {
  // What the stage was handed has changed: asked before the first draw, and again at each change, with the look's
  // context already made for it. A drawer builds and takes down what it draws here, never in a draw
  take(taken: Taken): void
  // One frame, in the list's order. Nothing is made here
  draw(frame: Frame): void
  // Draws the picture to the screen, once every drawer has drawn. The last drawer of the list that has this is
  // asked, in place of the renderer's own render of the scene
  present?(): void
  // Fills its own part of what a check reads
  count?(out: DrawCounts): void
  // Takes down and disposes of everything it made
  dispose(): void
}

// The rig is the camera in the strip's own frame. Beside drawing, it says where it stands
export interface RigDrawer extends Drawer {
  // Its own place along the strip at the instant drawn, which the crowd's bands are measured from
  readonly s: number
  // The stretch of the strip in the picture, from its bottom edge to its top or to where sight ends, which a
  // shadow map is fitted to
  readonly near: number
  readonly far: number
}

// The scene builds a look's parts. Beside drawing, it says which light the look names as its sun
export interface SceneDrawer extends Drawer {
  readonly sun: Light | null
}

// The labels draw every short label. Beside their own, they give any other drawer room for one
export interface LabelDrawer extends Drawer, Labels {}

// Every drawer by its name, in the order the stage asks them. The rig comes first, since the scene, the shadows
// and the crowd's bands read where it stands; then what lies under the crowd, the crowd, the props, and what is
// laid over them; then the labels, after every drawer that writes one, since they send in their own draw what
// was written before it, and a label written after it would reach the picture a frame late; and the pipeline
// last, since it presents the picture
export interface Drawers {
  readonly rig: RigDrawer
  readonly scene: SceneDrawer
  readonly shadows: Drawer
  readonly crowd: Drawer
  readonly gates: Drawer
  readonly walls: Drawer
  readonly blockers: Drawer
  readonly hazards: Drawer
  readonly setPieces: Drawer
  readonly boss: Drawer
  readonly sparks: Drawer
  readonly popups: Drawer
  readonly tableau: Drawer
  readonly labels: LabelDrawer
  readonly pipeline: Drawer
}

export type DrawerName = keyof Drawers

// The list's order, written out
export const drawerNames = ['rig', 'scene', 'shadows', 'crowd', 'gates', 'walls', 'blockers', 'hazards', 'setPieces', 'boss', 'sparks', 'popups', 'tableau', 'labels', 'pipeline'] as const satisfies readonly DrawerName[]

// What the stage hands every drawer as it makes it
export interface StageContext {
  readonly renderer: WebGPURenderer
  readonly scene: Scene
  readonly camera: Camera
  // Whether the renderer started on WebGPU, and not on its WebGL 2 fallback
  readonly webgpu: boolean
  readonly events: StageEvents
  // The view of what is in play, as numbers and as uniforms. One of each for the stage's life, refilled before
  // the drawers draw
  readonly play: PlayView
  readonly nodes: PlayNodes
  // The context of the look in hand, made anew before each take
  look(): LookContext
  // Every drawer of the list, for the few that read another's. They are all there once the list is made: one is
  // read in a take or a draw, never while a drawer is being made
  readonly drawers: Drawers
}

export type MakeDrawer<D extends Drawer = Drawer> = (context: StageContext) => D

// What the stage makes its list from: a maker under every name
export type DrawerTable = { readonly [Name in DrawerName]: MakeDrawer<Drawers[Name]> }

const idle: Drawer = Object.freeze({ take() {}, draw() {}, dispose() {} })

// Every drawer not built yet is this one value, which draws nothing
export const stubDrawer: MakeDrawer = () => idle
