import { banked } from './strip/banked.ts'
import { descending } from './strip/descending.ts'
import { flat } from './strip/flat.ts'
import { tube } from './strip/tube.ts'

// The kinds of strip, a line for each. This is the only file that imports one: a look names a kind by its id, and
// the stage finds it here
export const strips = { flat, banked, tube, descending }

export type StripId = keyof typeof strips
