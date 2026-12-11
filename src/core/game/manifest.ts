import type { DeepPartial, Naming, Shown, SpecOf } from '../rules/kind.ts'
import type { Level, Place, Specs } from '../rules/level.ts'
import { isBuilt, validateLevel } from '../rules/level.ts'
import { kinds as registered } from '../rules/registry.ts'
import type { Kinds } from '../rules/registry.ts'
import type { Carried, RunOptions } from '../rules/run.ts'
import type { Tuning } from '../rules/tuning.ts'
import type { Journey } from './journey.ts'
import type { Progress } from './progress.ts'
import { beats, maps } from './registry.ts'
import type { Step } from './sequence.ts'

// A game's manifest is the one file that declares the game: the core holds the engine, and a game is data, looks
// and this. It names who the game is, the axes its levels are placed on, its ideas with the maps that show them,
// its journeys, how its sound follows a level's place, and its own numbers and words

export interface Manifest {
  // Small letters, digits and hyphens: its folder among the games, and the middle of its storage keys. No word
  // the core's own code uses
  readonly id: string
  readonly title: string
  // A line under the title
  readonly line?: string
  // The axes every level is placed on, by id, in the order a card lists them
  readonly axes?: Readonly<Record<string, Axis>>
  // Each a group of one or two journeys with the map that shows them. A game with none is whole: its title leads
  // to the card of its next open level
  readonly ideas?: readonly Idea[]
  readonly journeys: readonly Journey[]
  // How a level's place on an axis is heard, in its pitch and its tempo
  readonly sound?: { readonly pitch?: Voiced; readonly tempo?: Voiced }
  // The game's own numbers, laid over the core's. A level's are laid over these
  readonly tuning?: DeepPartial<Tuning>
  // The game's own words, by id: a kind's name, or a word of the page's own
  readonly words?: Readonly<Record<string, string>>
}

// How far a power of ten on an axis shifts a voicing, by the axis's id: in octaves, up where it is above 0
export interface Voiced {
  readonly axis: string
  readonly perPower: number
}

// One coordinate every level of a game carries, and how it is said
export interface Axis {
  readonly name: string
  // A value on the axis in words, by the scale's own wording or the game's
  format(value: number): string
  // How far its value has moved after some seconds of a level's play, for an axis that moves while a level plays.
  // It is given apart from the level's place, since a small move laid on a value far from 0 is lost to rounding:
  // a picosecond is nothing beside a date 66 years back
  moved?(place: Place, secondsPlayed: number): number
}

// One of a game's ideas: one journey, or two tied on one map
export interface Idea {
  readonly id: string
  readonly name: string
  readonly line?: string
  readonly journeys: readonly [string] | readonly [string, string]
  readonly map?: MapSpec
}

// A map by its kind's id, with that kind's own parameters beside it
export type MapSpec = SpecOf<typeof maps>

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
  const axes = manifest.axes ?? {}
  for (const [id, axis] of Object.entries(axes)) {
    if (!idForm.test(id)) faults.push(`The axis '${id}' has an id that is not small letters, digits and hyphens alone.`)
    if (axis.name === '') faults.push(`The axis '${id}' has no name.`)
  }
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
      // A game that names its axes places its levels on them alone
      if (manifest.axes) for (const axis of Object.keys(level.place ?? {})) if (!Object.hasOwn(axes, axis)) faults.push(`${named} is placed on the axis '${axis}', which the game does not name.`)
    }
    journeyFaults(manifest, journey, holder, lookIds, faults)
  })

  ideaFaults(manifest, journeys, faults)
  for (const [part, voiced] of [['pitch', manifest.sound?.pitch], ['tempo', manifest.sound?.tempo]] as const) {
    if (!voiced) continue
    if (manifest.axes && !Object.hasOwn(axes, voiced.axis)) faults.push(`The game's ${part} follows the axis '${voiced.axis}', which the game does not name.`)
    if (!Number.isFinite(voiced.perPower)) faults.push(`The game's ${part} moves by ${voiced.perPower} a power of ten, which is no number.`)
  }
  return faults
}

// Every fault in what a journey names beside its levels: the axis it stands on, its span, its stretches and
// marks, its dials, and the steps of its passage and its ending
function journeyFaults(manifest: Manifest, journey: Journey, holder: string, lookIds: readonly string[] | undefined, faults: string[]): void {
  // A game that names no axes leaves its journeys' axes unchecked
  const axes = manifest.axes
  const axisFault = (axis: string, what: string): void => {
    if (axes && !Object.hasOwn(axes, axis)) faults.push(`${holder} ${what} the axis '${axis}', which the game does not name.`)
  }
  if (journey.along !== undefined) axisFault(journey.along, 'stands on')
  if (journey.span && journey.span.to !== null && !(journey.span.from < journey.span.to)) faults.push(`${holder} spans ${journey.span.from} to ${journey.span.to}, which runs backwards.`)
  if (journey.levelSpan !== undefined && !(journey.levelSpan > 0)) faults.push(`${holder} stands a level at ${journey.levelSpan} times its place, which is not above 0.`)

  const rungs = new Set<string>()
  for (const rung of journey.rungs ?? []) {
    if (rungs.has(rung.id)) faults.push(`${holder} has two rungs named '${rung.id}'.`)
    rungs.add(rung.id)
    if (!('horizon' in rung) && !(rung.from < rung.to)) faults.push(`${holder} has the rung '${rung.id}' from ${rung.from} to ${rung.to}, which runs backwards.`)
  }
  const marks = new Set<string>()
  for (const mark of journey.marks ?? []) {
    if (marks.has(mark.id)) faults.push(`${holder} has two marks named '${mark.id}'.`)
    marks.add(mark.id)
    if (!Number.isFinite(mark.at)) faults.push(`${holder} has the mark '${mark.id}' at ${mark.at}, which is no place.`)
    if (mark.source === '') faults.push(`${holder} has the mark '${mark.id}' with an empty source.`)
  }
  for (const stretch of journey.stretches ?? []) if (!(stretch.from < stretch.to)) faults.push(`${holder} has the stretch '${stretch.name}' from ${stretch.from} to ${stretch.to}, which runs backwards.`)

  if (journey.dials) {
    axisFault(journey.dials.clock, 'reads its dials from')
    for (const mark of journey.dials.marks) if (!marks.has(mark)) faults.push(`${holder} has a dial for the mark '${mark}', which it does not have.`)
  }
  if (journey.passage) {
    axisFault(journey.passage.along, 'plays its passage along')
    stepFaults(journey.passage.steps, `${holder}'s passage`, faults)
  }
  const { ending } = journey
  if (ending) {
    if (ending.opensAfter !== 'last-built' && !journey.levels.some((level) => level.id === ending.opensAfter)) faults.push(`${holder}'s ending opens after the level '${ending.opensAfter}', which the journey does not hold.`)
    if (ending.rung !== undefined && !rungs.has(ending.rung)) faults.push(`${holder}'s ending stands on the rung '${ending.rung}', which the journey does not have.`)
    if (lookIds && ending.look !== undefined && !lookIds.includes(ending.look)) faults.push(`${holder}'s ending names the look '${ending.look}', which the game's loaders do not hold.`)
    stepFaults(ending.steps, `${holder}'s ending`, faults)
  }
}

// Every fault in a sequence's steps: a beat the registry does not hold, or a step with no length
function stepFaults(steps: readonly Step[], holder: string, faults: string[]): void {
  if (steps.length === 0) faults.push(`${holder} has no step.`)
  steps.forEach((step, place) => {
    if (step.beats.length === 0) faults.push(`${holder}, step ${place}, has no beat.`)
    for (const beat of step.beats) if (!Object.hasOwn(beats, beat.kind)) faults.push(`${holder}, step ${place}, names the beat '${beat.kind}', which no table holds.`)
    if (typeof step.ticks === 'number' && !(step.ticks > 0 && Number.isInteger(step.ticks))) faults.push(`${holder}, step ${place}, lasts ${step.ticks} ticks, which is not a whole number above 0.`)
    if (step.ticksAPower !== undefined && !(step.ticksAPower > 0)) faults.push(`${holder}, step ${place}, takes ${step.ticksAPower} ticks a power, which is not above 0.`)
  })
}

// Every fault in a game's ideas: each names one journey or two that the game holds, and a map of a kind the
// registry holds, whose own checks it passes
function ideaFaults(manifest: Manifest, journeys: ReadonlySet<string>, faults: string[]): void {
  const ideas = new Set<string>()
  manifest.ideas?.forEach((idea, place) => {
    const holder = idea.id === '' ? `Idea ${place}` : `The idea '${idea.id}'`
    if (idea.id === '') faults.push(`${holder} has no id.`)
    else if (ideas.has(idea.id)) faults.push(`${holder} shares its id with another.`)
    ideas.add(idea.id)
    if (idea.name === '') faults.push(`${holder} has no name.`)
    for (const id of idea.journeys) if (!journeys.has(id)) faults.push(`${holder} shows the journey '${id}', which the game does not hold.`)
    if (idea.journeys.length === 2 && idea.journeys[0] === idea.journeys[1]) faults.push(`${holder} shows the journey '${idea.journeys[0]}' twice.`)
    const { map } = idea
    if (!map) return
    if (!Object.hasOwn(maps, map.kind)) {
      faults.push(`${holder} has a map of the kind '${map.kind}', which no table holds.`)
      return
    }
    for (const fault of mapFaults(map, idea, manifest)) faults.push(fault)
  })
}

// A map's own checks, by its kind
function mapFaults(map: MapSpec, idea: Idea, manifest: Manifest): readonly string[] {
  if (map.kind === 'timeline') return maps.timeline.validate(map, idea, manifest)
  return maps.ladders.validate(map, idea, manifest)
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

// What a journey's rules show of what the journey carries, in the game's words, gathered from each rule that is
// built and shows anything, in the order the journey names them. With no level it is what stands beside the
// journey's map: what the journey carries on from the furthest of its levels to have left anything, or what a new
// journey carries where none has. Given a level, by its id, it is what that level starts with, for its card. A
// journey or a level the game does not hold shows nothing
export function shown(manifest: Manifest, journey: string, progress: Progress, kinds: Kinds = registered, level?: string): readonly Shown[] {
  const held = manifest.journeys.find((one) => one.id === journey)
  if (!held) return []
  let carried: Carried | undefined
  if (level === undefined) {
    const left = Object.hasOwn(progress.carried, journey) ? progress.carried[journey] : {}
    const furthest = held.levels.findLast((one) => Object.hasOwn(left, one.id))
    if (furthest) carried = left[furthest.id]
  } else {
    const found = held.levels.find((one) => one.id === level)
    if (!found) return []
    carried = startOf(manifest, found, progress).carried
  }

  const { words } = manifest
  const naming: Naming = { kinds, name: (id, own) => (words && Object.hasOwn(words, id) ? words[id] : own) }
  const said: Shown[] = []
  for (const id of held.rules) {
    const rule = Object.hasOwn(kinds.journeyRules, id) ? kinds.journeyRules[id] : undefined
    if (!rule?.built || !rule.shows) continue
    said.push(...rule.shows(carried && Object.hasOwn(carried, id) ? rule.parse(carried[id]) : rule.fresh(), naming))
  }
  return said
}

// How a level's place is heard: a factor on the pitch of every voice, and one on the tempo
export interface Voicing {
  pitch: number
  tempo: number
}

// A factor of 2 to the power of how many octaves a level's place moves a voicing: perPower octaves for each power
// of ten its value on the axis stands from 1. A place with no value on the axis, or one that no power of ten
// reaches, as a date in the past, is heard at 1
function octaves(by: Voiced | undefined, place: Place | undefined): number {
  if (!by || !place || !Object.hasOwn(place, by.axis)) return 1
  const value = place[by.axis]
  return value > 0 && Number.isFinite(value) ? 2 ** (by.perPower * Math.log10(value)) : 1
}

// The voicing of a level of a game: 1 and 1 where the manifest does not say how pitch and tempo follow a level's
// place on its axes, and otherwise as far from 1 as the place stands from 1 on each axis
export function voicing(manifest: Manifest, level: Level<Specs>): Voicing {
  return { pitch: octaves(manifest.sound?.pitch, level.place), tempo: octaves(manifest.sound?.tempo, level.place) }
}
