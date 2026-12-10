import { count } from './beats/count.ts'
import { dark } from './beats/dark.ts'
import { fuse } from './beats/fuse.ts'
import { one } from './beats/one.ts'
import { pullback } from './beats/pullback.ts'
import { regear } from './beats/regear.ts'
import { thin } from './beats/thin.ts'
import { words } from './beats/words.ts'
import { ladders } from './maps/ladders.ts'
import { timeline } from './maps/timeline.ts'

// The game layer's kinds, a table for each family and a line for each kind. This is the only file that imports
// one: a passage or an ending names a beat by its id, and an idea its map, and each is found here. Their views
// are in the shell's registry, by the same ids
export const beats = { fuse, pullback, count, regear, thin, dark, one, words }
export const maps = { timeline, ladders }

export type BeatId = keyof typeof beats
export type MapId = keyof typeof maps
