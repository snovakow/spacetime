import { defineLook } from '../look.ts'
import type { Look, Palette } from '../look.ts'

// The plain look is the smallest look there is: its id and nothing else. Every drawer holds the plain form of
// what it draws, so a look that gives nothing is drawn whole, in these colours. A level is drawn in it until it
// has a look of its own, and so is whatever a look leaves out
export const plain: Look = defineLook({ id: 'plain' })

// The colours of the plain forms. A look's palette is laid over these, and its variant's over that, so a look
// names only the colours it changes
export const plainPalette: Palette = Object.freeze({
  sky: '#1c2030',
  ground: '#2a2f3d',
  strip: '#b9bdc4',
  wall: '#596170',
  unit: '#2bb3a0',
  prey: '#8fd16a',
  threat: '#e0862f',
  shot: '#ffe9a8',
  gate: '#8ea2c8',
  pickup: '#f6d04d',
  blocker: '#7d6a58',
  hazard: '#d2452f',
  setPiece: '#6f7f5a',
  boss: '#a03a4a',
  remnant: '#6b6f78',
  text: '#ffffff',
  gain: '#58d68d',
  loss: '#ff6b5e',
})

// The palette a look is drawn in: the plain one, the look's over it, and over that the variant's, which is the
// look's own by the id given or its first where none is named
export function paletteOf(look: Look | null, variant: string | null): Palette {
  const palette = { ...plainPalette }
  for (const over of [look?.palette, variantOf(look, variant)?.palette]) {
    for (const [name, colour] of Object.entries(over ?? {})) if (colour !== undefined) palette[name] = colour
  }
  return palette
}

// The variant of a look that is drawn: the one named, or the first, which is the one recommended
export function variantOf(look: Look | null, variant: string | null) {
  const variants = look?.variants
  if (!variants || variants.length === 0) return null
  return variants.find((one) => one.id === variant) ?? variants[0]
}
