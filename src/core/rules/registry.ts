import { advance } from './behaviours/advance.ts'
import type { Behaviour } from './behaviours/behaviour.ts'
import { flee } from './behaviours/flee.ts'
import { hold } from './behaviours/hold.ts'
import { multiply as multiplyBody } from './behaviours/multiply.ts'
import { race } from './behaviours/race.ts'
import { seek } from './behaviours/seek.ts'
import { steal } from './behaviours/steal.ts'
import { current } from './elements/current.ts'
import { dark } from './elements/dark.ts'
import type { Element } from './elements/element.ts'
import { front } from './elements/front.ts'
import { impact } from './elements/impact.ts'
import { pulse } from './elements/pulse.ts'
import { shield } from './elements/shield.ts'
import { sweep } from './elements/sweep.ts'
import { zone } from './elements/zone.ts'
import type { Formation } from './formation.ts'
import { disc } from './formations/disc.ts'
import { rings } from './formations/rings.ts'
import { rows } from './formations/rows.ts'
import { add } from './gates/add.ts'
import { divide } from './gates/divide.ts'
import type { GateKind } from './gates/gate.ts'
import { multiply as multiplyGate } from './gates/multiply.ts'
import { subtract } from './gates/subtract.ts'
import { trait } from './gates/trait.ts'
import { moves } from './gateWays/moves.ts'
import { pair } from './gateWays/pair.ts'
import { timed } from './gateWays/timed.ts'
import type { GateWay } from './gateWays/way.ts'
import { fuse } from './journeyRules/fuse.ts'
import type { JourneyRule } from './journeyRules/journeyRule.ts'
import { lineage } from './journeyRules/lineage.ts'
import { pace } from './journeyRules/pace.ts'
import type { Stub } from './kind.ts'
import { marked } from './prey/marked.ts'
import { matched } from './prey/matched.ts'
import type { PreyRule } from './prey/prey.ts'
import { smaller } from './prey/smaller.ts'
import { fall } from './setPieces/fall.ts'
import { guard } from './setPieces/guard.ts'
import type { SetPieceKind } from './setPieces/setPiece.ts'
import { armoured } from './traits/armoured.ts'
import { farReaching } from './traits/farReaching.ts'
import { fertile } from './traits/fertile.ts'
import { frugal } from './traits/frugal.ts'
import { keen } from './traits/keen.ts'
import { spined } from './traits/spined.ts'
import { swift } from './traits/swift.ts'
import { symbiotic } from './traits/symbiotic.ts'
import type { Trait } from './traits/trait.ts'
import { engulf } from './verbs/engulf.ts'
import { fire } from './verbs/fire.ts'
import { harvest } from './verbs/harvest.ts'
import type { Verb } from './verbs/verb.ts'

// The rules' kinds, a table for each family and a line for each kind. This is the only file that imports a kind:
// a kind reaches another through the tables it is handed, so a test can hand tables of its own. Every key is
// written out, and two families share the id multiply, which is why it is imported under two names
export const gates = { add, multiply: multiplyGate, subtract, divide, trait }
export const gateWays = { moves, pair, timed }
export const formations = { rows, rings, disc }
export const verbs = { fire, engulf, harvest }
export const prey = { marked, matched, smaller }
export const behaviours = { hold, advance, seek, multiply: multiplyBody, steal, flee, race }
export const setPieces = { fall, guard }
export const elements = { impact, pulse, sweep, zone, current, front, dark, shield }
export const traits = { swift, fertile, armoured, keen, spined, symbiotic, farReaching, frugal }
export const journeyRules = { fuse, lineage, pace }

export const kinds = { gates, gateWays, formations, verbs, prey, behaviours, setPieces, elements, traits, journeyRules }

export type GateId = keyof typeof gates
export type GateWayId = keyof typeof gateWays
export type FormationId = keyof typeof formations
export type VerbId = keyof typeof verbs
export type PreyId = keyof typeof prey
export type BehaviourId = keyof typeof behaviours
export type SetPieceId = keyof typeof setPieces
export type ElementId = keyof typeof elements
export type TraitId = keyof typeof traits
export type JourneyRuleId = keyof typeof journeyRules

// A family's table as the rules read it: any ids, each a kind of that family or a stub
type Table<Kind> = Readonly<Record<string, Kind | Stub>>

// The same ten tables, typed loosely enough for a test to hand its own
export interface Kinds {
  readonly gates: Table<GateKind<unknown, object>>
  readonly gateWays: Table<GateWay<unknown, object>>
  readonly formations: Table<Formation<unknown, object>>
  readonly verbs: Table<Verb<unknown, object>>
  readonly prey: Table<PreyRule<unknown, object>>
  readonly behaviours: Table<Behaviour<unknown, object>>
  readonly setPieces: Table<SetPieceKind<unknown, object>>
  readonly elements: Table<Element<unknown, object>>
  readonly traits: Table<Trait<object>>
  readonly journeyRules: Table<JourneyRule<unknown, object>>
}
