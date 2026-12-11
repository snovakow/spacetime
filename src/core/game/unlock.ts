import { isBuilt } from '../rules/level.ts'
import type { Level } from '../rules/level.ts'
import type { Journey } from './journey.ts'
import type { Manifest } from './manifest.ts'
import type { Progress } from './progress.ts'

// Which of a game's levels and endings can be played, from what has been finished. Every journey is open from
// the start, and within one a level opens once the level before it among those that can be played is finished,
// so a level with nothing to play yet holds back none after it. A journey's ending opens once the level it
// follows is finished

// Whether a level, by its id, has been finished at least once
const finished = (progress: Progress, level: string): boolean => Object.hasOwn(progress.levels, level) && progress.levels[level].stars >= 1

// The journey that holds a level, by the level's id, with the level
function holding(manifest: Manifest, level: string): { journey: Journey; level: Level } | null {
  for (const journey of manifest.journeys) for (const one of journey.levels) if (one.id === level) return { journey, level: one }
  return null
}

// The level a journey's ending follows: the one it names where that can be played, and otherwise the last of the
// journey's levels that can be, as the page plays it. None where the journey has no ending or nothing to play
export function endingFollows(journey: Journey): Level | null {
  if (!journey.ending) return null
  const built = journey.levels.filter((level) => isBuilt(level))
  const { opensAfter } = journey.ending
  return (opensAfter !== 'last-built' ? built.find((level) => level.id === opensAfter) : undefined) ?? built.at(-1) ?? null
}

// Whether a level, by its id, can be started: one with something to play whose journey's built level before it
// has been finished, or that has none before it. Named for the level, since a window of time in the rules is
// open by another function
export function levelOpen(manifest: Manifest, level: string, progress: Progress): boolean {
  const held = holding(manifest, level)
  if (!held || !isBuilt(held.level)) return false
  const place = held.journey.levels.indexOf(held.level)
  const before = held.journey.levels.slice(0, place).findLast((one) => isBuilt(one))
  return !before || finished(progress, before.id)
}

// What Next leads to from a level: the next built level of its journey, or else the journey's ending where it
// follows this level, or nothing
export function follows(manifest: Manifest, level: string): { level: string } | { ending: string } | null {
  const held = holding(manifest, level)
  if (!held) return null
  const { journey } = held
  const next = journey.levels.slice(journey.levels.indexOf(held.level) + 1).find((one) => isBuilt(one))
  if (next) return { level: next.id }
  return endingFollows(journey)?.id === level ? { ending: journey.id } : null
}

// Whether a journey's ending can be played: the level it follows has been finished
export function endingOpen(journey: Journey, progress: Progress): boolean {
  const after = endingFollows(journey)
  return after !== null && finished(progress, after.id)
}

// What a game's title leads to where the game has no ideas: the card of its next open level, which is the first
// open level not yet finished, in the order of its journeys and their levels, or the last open level where every
// one is finished. Null where nothing can be played
export function nextOpen(manifest: Manifest, progress: Progress): string | null {
  let last: string | null = null
  for (const journey of manifest.journeys) {
    for (const level of journey.levels) {
      if (!levelOpen(manifest, level.id, progress)) continue
      if (!finished(progress, level.id)) return level.id
      last = level.id
    }
  }
  return last
}
