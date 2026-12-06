import type { Kinds } from '../rules/registry.ts'
import type { Carried, Result } from '../rules/run.ts'
import type { Journey } from './journey.ts'

// What a player has done in a game, as it is saved
export interface Progress {
  // By level id, which is one of a kind across a game's journeys: the most stars a finish has won, and the
  // highest count a finish has ended on
  readonly levels: Readonly<Record<string, { readonly stars: 0 | 1 | 2 | 3; readonly best: number }>>
  // What each journey's rules carry on: by journey id, then by the id of the level that left it. A level is
  // started with what the built level before it in its journey left, so a replay replaces what that level left,
  // and an earlier level starts without it
  readonly carried: Readonly<Record<string, Readonly<Record<string, Carried>>>>
  // The journeys whose endings have been shown in full, by id
  readonly endings: readonly string[]
}

// Nothing done yet. It cannot be changed: progress is made anew whenever a level ends
export const emptyProgress: Progress = Object.freeze({ levels: Object.freeze({}), carried: Object.freeze({}), endings: Object.freeze([]) })

// The shape of the saved text, which says its version so that a later shape can tell an earlier one from its own
const version = 1

// The progress with a level's result, and what its journey's rules carry on from it, laid in. Only a finish is
// laid in: a run that was lost won no stars and carries nothing on, and the count it ended on is no best, since
// a level is finished only by reaching the end of its course. A finish keeps the most stars and the highest
// count either run won, and replaces what the level carried on before
export const record: (progress: Progress, journey: string, level: string, result: Result, carried: Carried) => Progress = (progress, journey, level, result, carried) => {
  if (!result.finished) return progress
  const before = Object.hasOwn(progress.levels, level) ? progress.levels[level] : null
  const stars = before && before.stars > result.stars ? before.stars : result.stars
  const best = before ? Math.max(before.best, result.count) : result.count
  const left = Object.hasOwn(progress.carried, journey) ? progress.carried[journey] : {}
  return {
    levels: { ...progress.levels, [level]: { stars, best } },
    carried: { ...progress.carried, [journey]: { ...left, [level]: carried } },
    endings: progress.endings,
  }
}

// The text read, as JSON, or nothing where it is none
function parsed(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// A value that is an object of named members, and not an array
function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// A member of a record, where it holds one of its own
const member = (held: Readonly<Record<string, unknown>>, key: string): unknown => (Object.hasOwn(held, key) ? held[key] : undefined)

// A level's stars and best count as saved, or null where either is malformed
function standing(saved: unknown): { stars: 0 | 1 | 2 | 3; best: number } | null {
  if (!isRecord(saved)) return null
  const stars = member(saved, 'stars')
  const best = member(saved, 'best')
  if (stars !== 0 && stars !== 1 && stars !== 2 && stars !== 3) return null
  if (typeof best !== 'number' || !Number.isFinite(best) || best < 0) return null
  return { stars, best }
}

// What was saved, made whole against the game's journeys and the tables of kinds: defaults for whatever is
// missing or malformed. A level or a journey the game no longer has is dropped, and so is what a rule carried
// that its journey no longer plays by; what a built rule carried is made whole by the rule itself. Text that is
// not progress at all, or progress of a version this does not know, is taken as nothing done
export const parseProgress: (text: string | null, journeys: readonly Journey[], kinds: Kinds) => Progress = (text, journeys, kinds) => {
  const saved = parsed(text)
  if (!isRecord(saved) || member(saved, 'version') !== version) return emptyProgress
  const savedLevels = member(saved, 'levels')
  const savedCarried = member(saved, 'carried')
  const savedEndings = member(saved, 'endings')
  const levels: Record<string, { stars: 0 | 1 | 2 | 3; best: number }> = {}
  const carried: Record<string, Record<string, Carried>> = {}
  for (const journey of journeys) {
    const left = isRecord(savedCarried) ? member(savedCarried, journey.id) : undefined
    for (const level of journey.levels) {
      const held = isRecord(savedLevels) ? standing(member(savedLevels, level.id)) : null
      if (held) levels[level.id] = held
      const brought = isRecord(left) ? member(left, level.id) : undefined
      if (!isRecord(brought)) continue
      const whole: Record<string, unknown> = {}
      for (const id of journey.rules) {
        const rule = kinds.journeyRules[id]
        if (Object.hasOwn(brought, id)) whole[id] = rule.built ? rule.parse(brought[id]) : brought[id]
      }
      carried[journey.id] = { ...carried[journey.id], [level.id]: whole }
    }
  }
  const endings: string[] = []
  if (Array.isArray(savedEndings)) {
    for (const ending of savedEndings) {
      if (typeof ending === 'string' && !endings.includes(ending) && journeys.some((journey) => journey.id === ending)) endings.push(ending)
    }
  }
  return { levels, carried, endings }
}

// The progress as the text that is saved, which says its version
export const writeProgress: (progress: Progress) => string = (progress) => {
  const { levels, carried, endings } = progress
  return JSON.stringify({ version, levels, carried, endings })
}
