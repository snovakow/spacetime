// Not built yet.

// A label is any short text drawn in the scene, a number or a word: a gate's own label, the mass's count riding
// over its centre, the number of a group a level counts. They are drawn as instanced quads over one atlas of
// glyphs. This file holds what a look gives the labels and what the labels give another drawer; drawing them
// comes with the stage

// What a label says of the count: nothing, a gain or a loss. Each has its colour
export type LabelTone = 'plain' | 'gain' | 'loss'

// What a look gives the labels
export interface LabelSkin {
  // The face its glyphs are drawn in, as CSS names a font
  readonly font?: string
  // A colour for each tone, as CSS writes one, over the palette's text, gain and loss
  readonly colours?: Readonly<Partial<Record<LabelTone, string>>>
  // Whether a label lies on the strip. It stands facing the camera unless this is set
  readonly lies?: boolean
  // A factor on every label's size, 1 when left out
  readonly size?: number
}

// Room for one label, which whoever asked for it writes and places
export interface Label {
  // What it says: a few glyphs. Asked when it changes, never each frame
  word(text: string, tone?: LabelTone): void
  // A whole number, written digit by digit so that no text is made, with a plus before a gain where signed is set
  number(value: number, tone?: LabelTone, signed?: boolean): void
  // Where it stands: a place on the strip, and a height off it. It may be asked each frame
  place(s: number, x: number, height: number): void
  // How much of it shows, 0 to 1, and a factor on its size. It starts hidden
  show(opacity: number, scale?: number): void
  // Gives its room back
  free(): void
}

// What the labels give another drawer: room for a label of its own, as a blocker's remaining count and a popup's
// rising number are
export interface Labels {
  add(): Label
}
