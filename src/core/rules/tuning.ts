import type { DeepPartial } from './kind.ts'
import { kinds } from './registry.ts'
import type { Kinds } from './registry.ts'
import { phaseTable } from './step.ts'
import { capacity } from './world.ts'

// Every number of the rules is kept by the phase or the kind that owns it, and gathered here, where a game and
// then a level may lay their own over it. No kind or phase imports this file but for its types

export interface Tuning {
  // The most ticks one advance takes
  maxSteps: number
  // How many rows each crowd is made to hold
  capacity: Record<'units' | 'bodies' | 'shots' | 'pickups', number>
  // Each phase's own numbers, by its name
  phases: NumbersOf<typeof phaseTable>
  // Each kind's own numbers, by its table and its id
  kinds: { [Family in keyof typeof kinds]: NumbersOf<(typeof kinds)[Family]> }
}

export type NumbersOf<Table> = { [K in keyof Table]: Table[K] extends { readonly tuning: infer N } ? N : never }

// A frame that ran long is caught up over this many ticks at most, and what is left of it is dropped, so a
// stall never becomes a longer one
const maxSteps = 5

type Numbers = { [key: string]: unknown }

function isNumbers(value: unknown): value is Numbers {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function copy(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copy)
  if (!isNumbers(value)) return value
  const made: Numbers = {}
  for (const [key, inner] of Object.entries(value)) made[key] = copy(inner)
  return made
}

// Lays one set of numbers over another, in place: a number or a list replaces what is under it, and a group of
// numbers is laid over the group under it
function lay(under: Numbers, over: Numbers): void {
  for (const [key, value] of Object.entries(over)) {
    if (value === undefined) continue
    const below = under[key]
    if (isNumbers(value) && isNumbers(below)) lay(below, value)
    else under[key] = copy(value)
  }
}

function freeze(value: unknown): void {
  if (typeof value !== 'object' || value === null) return
  Object.freeze(value)
  for (const inner of Object.values(value)) freeze(inner)
}

function numbersOf(table: Readonly<Record<string, { readonly tuning: object }>>): Numbers {
  const numbers: Numbers = {}
  for (const [id, part] of Object.entries(table)) numbers[id] = copy(part.tuning)
  return numbers
}

function isTuning(value: Numbers): value is Numbers & Tuning {
  return 'maxSteps' in value && 'capacity' in value && 'phases' in value && 'kinds' in value
}

// The defaults, gathered anew from every phase and from every kind of the tables handed, which are the
// registry's unless a test hands its own
export function gatherTuning(tables: Kinds = kinds): Tuning {
  const families: Numbers = {}
  for (const [family, table] of Object.entries(tables)) families[family] = numbersOf(table)
  const gathered: Numbers = { maxSteps, capacity: { ...capacity }, phases: numbersOf(phaseTable), kinds: families }
  if (!isTuning(gathered)) throw new Error('The tuning was gathered without one of its parts')
  return gathered
}

// The core's defaults. They are frozen: a run changes its own copy
export const tuning: Tuning = gatherTuning()
freeze(tuning)

// The core's numbers with others laid over them in turn: the game's, then the level's. Each call gives a copy of
// its own, which a run keeps and a trait may change
export function mergeTuning(...over: readonly (DeepPartial<Tuning> | undefined)[]): Tuning {
  const merged = gatherTuning()
  for (const numbers of over) if (isNumbers(numbers) && isNumbers(merged)) lay(merged, numbers)
  return merged
}
