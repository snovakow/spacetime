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
// view, and three readers share it. This is its first form, what fixes where it stands; what is drawn on it comes
// with the layout
export interface LadderLayout {
  // The journey it is the ladder of
  readonly journey: string
  // Its foot and its top, as powers of ten on the journey's axis
  readonly foot: number
  readonly top: number
  // Where it stands across the view, and how tall a power of ten is drawn, in pixels
  readonly x: number
  readonly perPower: number
}
