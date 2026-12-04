import type { DeepPartial } from '../rules/kind.ts'
import type { Level, Specs } from '../rules/level.ts'
import { isBuilt, validateLevel } from '../rules/level.ts'
import { kinds as registered } from '../rules/registry.ts'
import type { Kinds } from '../rules/registry.ts'
import type { RunOptions } from '../rules/run.ts'
import type { Tuning } from '../rules/tuning.ts'
import type { Journey } from './journey.ts'
import type { Progress } from './progress.ts'

// A game's manifest is the one file that declares the game: the core holds the engine, and a game is data, looks
// and this. This is its first form: who the game is, its journeys, and its own numbers and words. Its axes, its
// ideas with their maps, and how its sound follows a level's place come with the maps

export interface Manifest {
  // Small letters, digits and hyphens: its folder among the games, and the middle of its storage keys. No word
  // the core's own code uses
  readonly id: string
  readonly title: string
  readonly journeys: readonly Journey[]
  // The game's own numbers, laid over the core's. A level's are laid over these
  readonly tuning?: DeepPartial<Tuning>
  // The game's own words, by id: a kind's name, or a word of the page's own
  readonly words?: Readonly<Record<string, string>>
}

// A game's file exports what this returns, so that a key the type does not hold is refused
export function defineGame(manifest: Manifest): Manifest {
  return manifest
}

const idForm = /^[a-z0-9-]+$/

// Every fault in a game, in words, against the registry's tables unless others are handed. lookIds are the keys
// of the game's loaders, where the caller has them: a level may then name only a look they hold. A journey may
// name a rule that is not built yet, which a run passes over, and a level may have nothing to play yet
export function validateGame(manifest: Manifest, lookIds?: readonly string[], kinds: Kinds = registered): readonly string[] {
  const faults: string[] = []
  if (!idForm.test(manifest.id)) faults.push(`The game's id, '${manifest.id}', is not small letters, digits and hyphens alone.`)
  if (manifest.title === '') faults.push('The game has no title.')
  if (manifest.journeys.length === 0) faults.push('The game has no journey.')

  const journeys = new Set<string>()
  // A level's id keys its saved progress, so it is one of a kind across the whole game
  const levels = new Set<string>()
  manifest.journeys.forEach((journey, place) => {
    const holder = journey.id === '' ? `Journey ${place}` : `The journey '${journey.id}'`
    if (journey.id === '') faults.push(`${holder} has no id.`)
    else if (journeys.has(journey.id)) faults.push(`${holder} shares its id with another.`)
    journeys.add(journey.id)
    if (journey.name === '') faults.push(`${holder} has no name.`)

    const rules = new Set<string>()
    for (const rule of journey.rules) {
      if (!Object.hasOwn(kinds.journeyRules, rule)) faults.push(`${holder} names the rule '${rule}', which no table holds.`)
      else if (rules.has(rule)) faults.push(`${holder} names the rule '${rule}' twice.`)
      rules.add(rule)
    }

    if (journey.levels.length === 0) faults.push(`${holder} has no level.`)
    for (const level of journey.levels) {
      const named = `The level '${level.id}'`
      if (level.id !== '' && levels.has(level.id)) faults.push(`${named} is in the game twice.`)
      levels.add(level.id)
      for (const fault of validateLevel(level, kinds)) faults.push(`${named}: ${fault}`)
      if (lookIds && level.look !== undefined && !lookIds.includes(level.look)) faults.push(`${named} names the look '${level.look}', which the game's loaders do not hold.`)
    }
  })
  return faults
}

// How a run of one of a game's levels is made, by the page and by the tests alike: its journey's rules, what the
// built level before it in that journey left for them, and the game's numbers and words. A level the game does
// not hold is played under no rules
export function startOf(manifest: Manifest, level: Level<Specs>, progress: Progress): Pick<RunOptions, 'rules' | 'carried' | 'tuning' | 'words'> {
  const { tuning, words } = manifest
  for (const journey of manifest.journeys) {
    const place = journey.levels.findIndex((held) => held.id === level.id)
    if (place < 0) continue
    // The nearest level before it that can be played: one with nothing to play leaves nothing
    let before: Level | undefined
    for (let earlier = place - 1; earlier >= 0 && !before; earlier--) if (isBuilt(journey.levels[earlier])) before = journey.levels[earlier]
    const left = Object.hasOwn(progress.carried, journey.id) ? progress.carried[journey.id] : undefined
    // With nothing left for it a run's rules start as a new journey does
    const carried = before && left && Object.hasOwn(left, before.id) ? left[before.id] : undefined
    return { rules: journey.rules, carried, tuning, words }
  }
  return { rules: [], carried: undefined, tuning, words }
}

// How a level's place is heard: a factor on the pitch of every voice, and one on the tempo
export interface Voicing {
  pitch: number
  tempo: number
}

// The voicing of a level of a game. It is 1 and 1 until the manifest says how pitch and tempo follow a level's
// place on its axes
export const voicing: (manifest: Manifest, level: Level<Specs>) => Voicing = () => ({ pitch: 1, tempo: 1 })
