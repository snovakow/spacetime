// Not built yet.
import type { Canvas2D } from '../../canvas/tile.ts'
import type { LadderLayout } from '../../game/maps/map.ts'

// One ladder drawn on a 2D canvas, through the canvas kit's own context, for the map and for the change of gear
// alike, with focus the power of ten at the centre of the view. It writes data-focus and data-hand through the
// read-out's set. Until it is built it draws nothing
export const drawLadder: (context: Canvas2D, ladder: LadderLayout, focus: number, tick: number, set: (name: string, value: string | number) => void) => void = () => {}
