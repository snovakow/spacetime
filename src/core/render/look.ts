import type { Light, Node, Object3D, WebGPURenderer } from 'three/webgpu'
import type { Colours, TileSpec } from '../canvas/tile.ts'
import type { CueKind, CueLog } from '../rules/cues.ts'
import type { Shown, SpecOf } from '../rules/kind.ts'
import type { BuiltLevel, Specs } from '../rules/level.ts'
import type { ElementId } from '../rules/registry.ts'
import type { BlockerState, BossState, GateState, HazardState, SetPieceState, WallState } from '../rules/world.ts'
import type { CrowdSkin } from './crowd/skin.ts'
import type { FlashAsk } from './flash.ts'
import type { PlayNodes } from './kit/nodes.ts'
import type { LabelSkin } from './labels.ts'
import type { PipelineRecipe } from './pipeline.ts'
import type { PropSkin } from './props/skin.ts'
import type { Quality, Tier } from './quality.ts'
import type { strips } from './registry.ts'
import type { SparkSkin } from './sparks.ts'
import type { StripShape } from './strip/shape.ts'
import type { Tiles } from './tiles.ts'

// A look is a level's drawing code: one module, which says how everything the rules hold is drawn and what stands
// round it. Only its id is required. Every drawer holds the plain form of what it draws, so whatever a look
// leaves out is drawn plain, and a look that gives its id alone is the plain look by another name. A look holds
// nothing of the renderer's: its parts and skins are recipes, which the stage builds for the renderer it has and
// takes down again

// The types of everything a look names, passed on from here so that one line carries them all to a look
export type { Canvas2D, Colours, Gradient, TileOptions, TileSpec } from '../canvas/tile.ts'
export type { CrowdShape, CrowdSkin, InstanceNodes } from './crowd/skin.ts'
export type { FlashAsk } from './flash.ts'
export type { Bone, Clip, Figure, Key } from './kit/figure.ts'
export type { Motion } from './kit/motion.ts'
export type { PlayNodes } from './kit/nodes.ts'
export type { LabelSkin, LabelTone } from './labels.ts'
export type { PipelineNode, PipelineRecipe, ScenePass } from './pipeline.ts'
export type { Prop, PropSkin } from './props/skin.ts'
export type { SparkSkin } from './sparks.ts'
export type { StripFrame, StripFrameNodes, StripShape } from './strip/shape.ts'
export type { Tiles } from './tiles.ts'

// The one view of what is in play that every part and skin reads: its only clock and, with what the journey's
// rules show it carries, its only state. So a held tick always draws one picture. It is numbers only, and one
// object for the stage's life, which the stage refills before the drawers draw: what follows the clock in every
// frame, and the rest when a step is taken. While a sequence is drawn it is filled from the sequence: its clock,
// its tableau's count and spread, and everything else neutral
export interface PlayView {
  // The game's clock for what is drawn, the run's or the sequence's, and how far the frame is past its last step
  readonly tick: number
  readonly alpha: number
  // The world's own seconds at the instant drawn, which the pace scales
  readonly time: number
  readonly pace: number
  readonly count: number
  // 0 to 1 along the level's course
  readonly progress: number
  // The mass's centre on the strip, at the last step and the one before it, for a part to mix by alpha
  readonly centre: { readonly s: number; readonly x: number; readonly lastS: number; readonly lastX: number }
  // How far along the strip is seen, in its units: Infinity for no limit
  readonly sight: number
  // The world's seconds of untouchability left
  readonly shield: number
  // A factor on the formation's spacing, and one on the mass's advance, each 1 when neutral
  readonly spread: number
  readonly flow: number
  // 1, or -1 once a run back has turned. A skin may face its figures by it
  readonly heading: number
  // 0 to 1: what the flash rule allows at this instant, and 0 where motion is stilled. A look brightens the
  // whole picture only by this
  readonly flash: number
  // Ticks since a kind of cue last fired, and Infinity before it has. It is how a part answers what happened:
  // a strike, a turn, the finish, critical mass
  since(kind: CueKind): number
}

// The look's named colours, each as CSS writes one, which three and the canvas both read. A look may add names
// of its own to these
export interface Palette extends Colours {
  readonly sky: string
  readonly ground: string
  readonly strip: string
  readonly wall: string
  readonly unit: string
  readonly prey: string
  readonly threat: string
  readonly shot: string
  readonly gate: string
  readonly pickup: string
  readonly blocker: string
  readonly hazard: string
  readonly setPiece: string
  readonly boss: string
  // What is left where something was lost
  readonly remnant: string
  // A label that says nothing of the count, one that says a gain, and one that says a loss
  readonly text: string
  readonly gain: string
  readonly loss: string
}

// What every part and skin of a look is handed as the stage builds it
export interface LookContext {
  readonly renderer: WebGPURenderer
  // Whether the renderer started on WebGPU, and not on its WebGL 2 fallback
  readonly webgpu: boolean
  readonly tier: Tier
  readonly quality: Quality
  readonly reduceMotion: boolean
  // The plain palette with the look's laid over it, and the variant's over that
  readonly palette: Palette
  // The level in play, with what its data says of each thing a skin draws. It is null while a sequence is drawn,
  // when only the backdrop, the light, the units' skin and the pipeline are built
  readonly level: BuiltLevel<Specs> | null
  // The one mapping from the strip to the world
  readonly shape: StripShape
  // A tile's picture, by its name
  readonly tiles: Tiles
  // The view of what is in play, as numbers and as the same numbers in a shader
  readonly play: PlayView
  readonly nodes: PlayNodes
  // The run's cues, for a part that places something where a cue fell: it reads on from a place of its own in
  // the log. null while a sequence is drawn
  readonly cues: CueLog | null
  // What the journey's rules show for this run, already in the game's words, so that a look may dress the mass by
  // a trait it carries. A level may add to it as it is played, so it is read where it is used, not kept
  readonly carried: readonly Shown[]
}

// What a part of a look builds
export interface Drawing {
  readonly object: Object3D
  // Each frame, from the context's view of what is in play
  update?(): void
  dispose(): void
  // Laid on the scene while the part stands. The fog that keeps to the mass's sight is laid over a look's own
  readonly fog?: Node
  readonly background?: Node
  // A light part may name one light as the look's sun: the shadow map is fitted to it, and the pipeline's nodes
  // are handed it
  readonly sun?: Light
}

// One piece of a look's scene, as a recipe
export type Part = (context: LookContext) => Drawing

// One of the two or three forms of a look that are there to be compared. It lays its own over the look's: its
// colours and its tiles by their names, and its light and its recipe each in place of the look's whole
export interface Variant {
  readonly id: string
  readonly palette?: Partial<Palette>
  readonly light?: Part
  // Its own tiles, by name: one under a name the look also gives is drawn in place of the look's, wherever a
  // part asks for that name. The look's limits hold of the tiles drawn in each variant, not of all it names
  readonly tiles?: Readonly<Record<string, TileSpec>>
  readonly pipeline?: PipelineRecipe
}

export interface Look {
  readonly id: string
  readonly palette?: Partial<Palette>
  // The kind of strip, with that kind's own data beside its id. Flat when left out, and flat in a stand whatever
  // is named
  readonly strip?: SpecOf<typeof strips>
  readonly skins?: {
    readonly units?: CrowdSkin
    // By the level's own name for each of its cast, with default for the rest
    readonly bodies?: Readonly<Record<string, CrowdSkin>>
    readonly shots?: CrowdSkin
    readonly pickups?: CrowdSkin
    readonly gates?: PropSkin<GateState>
    readonly walls?: PropSkin<WallState>
    // By the level's own name for how a blocker is drawn, with default for the rest
    readonly blockers?: Readonly<Record<string, PropSkin<BlockerState>>>
    // By the kind of element a hazard is
    readonly hazards?: Readonly<Partial<Record<ElementId, PropSkin<HazardState>>>>
    // By the level's own id for each piece
    readonly setPieces?: Readonly<Record<string, PropSkin<SetPieceState>>>
    readonly boss?: PropSkin<BossState>
    readonly labels?: LabelSkin
    // By the kind of cue a spark is born of
    readonly sparks?: Readonly<Partial<Record<CueKind, SparkSkin>>>
  }
  // The six parts of its scene. The finale is what the level ends on at critical mass: it is built with the rest,
  // and shows itself by what it reads of the run
  readonly backdrop?: Part
  readonly light?: Part
  readonly ground?: Part
  readonly scenery?: Part
  readonly air?: Part
  readonly finale?: Part
  // Its tiles, by name. Of those a part asks for, two that move at the most
  readonly tiles?: Readonly<Record<string, TileSpec>>
  // What it draws over the whole picture, as named nodes in order
  readonly pipeline?: PipelineRecipe
  // Which kinds of cue ask for a flash. Each passes the flash rule, and what the rule allows comes back in the
  // view of the run
  readonly flash?: Readonly<Partial<Record<CueKind, FlashAsk>>>
  // The first is the one recommended, and is drawn where none is named
  readonly variants?: readonly Variant[]
}

// A look's file exports what this returns as its default, so that a key the type does not hold is refused, and
// passes on the sound palette of the file beside it
export function defineLook(look: Look): Look {
  return look
}
