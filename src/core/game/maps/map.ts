import type { Built } from '../../rules/kind.ts'
import type { Journey } from '../journey.ts'
import type { Idea, Manifest } from '../manifest.ts'

// A kind of map is how one of a game's ideas shows its journeys: their levels in place, locked or open, on an
// axis drawn to scale. Its parameters, its checks and its layout are here in the game layer, pure, and its
// drawing is its view in the shell. S is the data a manifest gives it beside its id, and L the layout its view
// draws
export interface MapKind<S = {}, L = unknown> extends Built<S> {
  // Every fault in the idea's map, in words, against the manifest that holds it
  validate(spec: S, idea: Idea, manifest: Manifest): readonly string[]
  // Only what is in view: at is where the view stands along the map, span how much of it the view holds, and
  // tick the page's clock, for whatever on it turns
  layout(spec: S, journeys: readonly Journey[], view: { at: number; span: number; tick: number }): L
}

// One ladder as a map lays it out, for the shell to draw, on the map and in the change of gear alike. It stands
// here, and not with the kind that lays it out, since a kind's file is reached only by its registry and its own
// view, and three readers share it. Every place on it is a power of ten on its journey's axis, so it holds for
// wherever the view stands: whoever draws it is handed the focus, the power at the middle of the view, and draws
// what of it is in view
export interface LadderLayout {
  // The journey it is the ladder of
  readonly journey: string
  // Its foot and its top, and the place it is measured from
  readonly foot: number
  readonly top: number
  readonly home: number
  // Where it stands across the view, in pixels from the view's middle: a layout is told how long its view is and
  // never how wide, so whoever draws it sets the middle. And the side its names stand on, -1 its left and 1 its
  // right
  readonly x: number
  readonly side: -1 | 1
  // How tall a power of ten is drawn, and how long the view is, in pixels
  readonly perPower: number
  readonly span: number
  // Whether a hand turns at each of its powers of ten, and at each of its marks
  readonly hands: boolean
  // The journey's named stretches, its marks and its levels, each where it stands. A mark with no source is left
  // out, and so is an end of a stretch that has none: it is null. A level says whether there is anything to play
  // in it
  readonly rungs: readonly { readonly id: string; readonly name: string; readonly from: number; readonly to: number }[]
  readonly marks: readonly { readonly id: string; readonly name: string; readonly at: number; readonly line?: string }[]
  readonly stretches: readonly { readonly name: string; readonly from: number | null; readonly to: number | null }[]
  readonly levels: readonly { readonly id: string; readonly name: string; readonly at: number; readonly built: boolean }[]
}
