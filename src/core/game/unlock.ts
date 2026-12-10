// Not built yet.
import type { Journey } from './journey.ts'
import type { Manifest } from './manifest.ts'
import type { Progress } from './progress.ts'

// Which of a game's levels and endings can be played, from what has been finished. Until it is built nothing is
// locked, as the page has played until now, nothing follows a level, and no ending is open

// Whether a level, by its id, can be started. Named for the level, since a window of time in the rules is open
// by another function
export const levelOpen: (manifest: Manifest, level: string, progress: Progress) => boolean = () => true

// What Next leads to from a level: the next built level of its journey, or the journey's ending, or nothing
export const follows: (manifest: Manifest, level: string) => { level: string } | { ending: string } | null = () => null

// Whether a journey's ending can be played
export const endingOpen: (journey: Journey, progress: Progress) => boolean = () => false
