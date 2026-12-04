import type { Kinds } from './registry.ts'
import type { Phase } from './step.ts'
import type { Tuning } from './tuning.ts'

// A kind is one of a family that data chooses from by its id: one verb among the verbs, one element among the
// elements. Each kind is a file, and its family's table in the registry holds one line for it

// A kind that is not built yet. Every table lands whole, so data can name a kind before its code is written, and
// the work that builds the kind fills its own file and edits no list
export interface Stub {
  readonly built: false
  readonly tuning: {}
}

// Every kind not yet built, in every table of every layer, is this one value
export const stub: Stub = Object.freeze({ built: false, tuning: Object.freeze({}) })

// Every phase not yet built is this one value, which changes nothing. It stands here and not beside the list of
// phases, since that file imports every phase
export const stubPhase: Phase = Object.freeze({ tuning: Object.freeze({}), run() {} })

// A kind that is built. S is the data a level gives it beside its id, and N its own numbers
export interface Built<S = {}, N extends object = {}> {
  readonly built: true
  // Its own numbers, which the tuning gathers, and which a game or a level may lay its own over
  readonly tuning: N
  // Never set: it carries the type of the kind's data to the level type
  readonly spec?: S
}

// The data a kind takes, which for a stub is none
export type SpecIn<Kind> = Kind extends Built<infer S, object> ? S : {}

// What data may name from a table: any one of its ids, with that kind's own data beside it
export type SpecOf<Table> = { [K in keyof Table]: { readonly kind: K } & SpecIn<Table[K]> }[keyof Table]

// What data may name from a table whose kinds apply several at once, each under its own id
export type WaysOf<Table> = { readonly [K in keyof Table]?: SpecIn<Table[K]> }

export type DeepPartial<T> = { readonly [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

// A kind's own numbers as a run holds them, which a game, a level and a trait may each have changed. A phase
// hands them to the kind it calls. They are found by the kind's family and id, since a run's tuning is gathered
// from the tables the run was handed, whose ids a test may have made
export function numbersFor(tuning: Tuning, family: keyof Kinds, id: string): object {
  const held: Readonly<Record<string, object>> = tuning.kinds[family]
  return held[id]
}

// What a kind is handed to reach another kind, and to say an id in the game's own words
export interface Naming {
  readonly kinds: Kinds
  // The game's word for an id, or the kind's own where the game has none
  name(id: string, own: string): string
}

// Something shown to the player by name: a trait carried, a choice offered
export interface Shown {
  readonly id: string
  readonly name: string
  readonly line?: string
}
