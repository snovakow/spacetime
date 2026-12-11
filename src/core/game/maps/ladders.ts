import { isBuilt } from '../../rules/level.ts'
import { crossing, placeOn } from '../../scale/scale.ts'
import type { Journey } from '../journey.ts'
import type { LadderLayout, MapKind } from './map.ts'

// A pair of ladders is the map of one journey or of two, each a ladder of powers of ten on its own axis, from the
// foot of its span to the top. They stand side by side and level at home, the place each is measured from, so the
// map is measured in powers of ten above home. A tie runs from each power of ten on one ladder to what crosses
// that much at the tie's rate on the other: with sizes on one, times on the other and a speed for the rate, the
// time that speed takes to cross each size

// A tie between two of the idea's journeys, by their ids, at a rate in the first one's unit to one of the second's
export interface Tie {
  readonly name: string
  readonly from: string
  readonly to: string
  readonly rate: number
}

export interface LaddersSpec {
  readonly ties?: readonly Tie[]
}

// One line of a tie: the power of ten it leaves on one ladder and where it lands on the other, how many powers it
// drops between the two as they stand level at home, and its two ends, each across the view from its middle and
// along the view from its trailing edge, in pixels
export interface TieLine {
  readonly name: string
  readonly from: number
  readonly to: number
  readonly drop: number
  readonly fromX: number
  readonly fromAt: number
  readonly toX: number
  readonly toAt: number
}

// What of a pair of ladders is in view. A ladder is laid out whole, since what stands on it is as little as its
// journey names, and whoever draws it draws the powers in view; a tie's lines are those that cross the view
export interface LaddersLayout {
  // Where the view stands, in powers of ten above home at its middle, and how long it is, in pixels
  readonly at: number
  readonly span: number
  readonly perPower: number
  // The least and the most the view may stand at: the lowest foot and the highest top
  readonly least: number
  readonly most: number
  readonly ladders: readonly LadderLayout[]
  readonly ties: readonly TieLine[]
}

// How many powers of ten a view holds, where that leaves a power tall enough for a hand, and the least a power
// is drawn tall, in pixels, where it does not
const powersInView = 12
const leastPerPower = 40
// How far apart two ladders stand, in powers of ten as they are drawn, and the least, in pixels, which leaves
// room between them for a hand's half and a power's name on each
const apart = 2.4
const leastApart = 160

// How tall a power of ten is drawn in a view so long, in pixels
export function perPowerOf(span: number): number {
  return Math.max(span / powersInView, leastPerPower)
}

// One journey's ladder: where it stands is for whoever lays several side by side
function ladderOf(journey: Journey, span: number, x: number, side: -1 | 1): LadderLayout {
  const axis = journey.along
  const power = (value: number): number => placeOn(value, 1)
  const levels: { id: string; name: string; at: number; built: boolean }[] = []
  for (const level of journey.levels) {
    const value = axis !== undefined && level.place && Object.hasOwn(level.place, axis) ? level.place[axis] * (journey.levelSpan ?? 1) : 0
    if (value > 0) levels.push({ id: level.id, name: level.name, at: power(value), built: isBuilt(level) })
  }
  const rungs: { id: string; name: string; from: number; to: number }[] = []
  for (const rung of journey.rungs ?? []) if (!('horizon' in rung)) rungs.push({ id: rung.id, name: rung.name, from: power(rung.from), to: power(rung.to) })
  const marks: { id: string; name: string; at: number; line?: string }[] = []
  for (const mark of journey.marks ?? []) {
    // A mark with no source is not drawn
    if (mark.source === undefined) continue
    marks.push(mark.line === undefined ? { id: mark.id, name: mark.name, at: power(mark.at) } : { id: mark.id, name: mark.name, at: power(mark.at), line: mark.line })
  }
  return {
    journey: journey.id,
    foot: journey.span ? power(journey.span.from) : 0,
    top: journey.span?.to ? power(journey.span.to) : 0,
    home: journey.span ? power(journey.span.home) : 0,
    x,
    side,
    perPower: perPowerOf(span),
    span,
    hands: journey.hands === true,
    rungs,
    marks,
    // An end of a stretch with no source is not drawn
    stretches: (journey.stretches ?? []).map((stretch) => ({ name: stretch.name, from: stretch.fromSource === undefined ? null : power(stretch.from), to: stretch.toSource === undefined ? null : power(stretch.to) })),
    levels,
  }
}

export const ladders: MapKind<LaddersSpec, LaddersLayout> = {
  built: true,
  tuning: {},
  validate(spec, idea, manifest) {
    const faults: string[] = []
    const named = `The ladders of the idea '${idea.id}'`
    for (const id of idea.journeys) {
      const journey = manifest.journeys.find((one) => one.id === id)
      if (!journey) continue
      const holder = `${named} show the journey '${id}', which`
      if (journey.along === undefined) faults.push(`${holder} stands on no axis.`)
      const span = journey.span
      if (!span) faults.push(`${holder} has no span.`)
      else if (span.to === null) faults.push(`${holder} has no top.`)
      else if (!(span.from > 0 && span.from <= span.home && span.home <= span.to)) faults.push(`${holder} spans ${span.from} to ${span.to} from ${span.home}, which is no ladder with its home on it.`)
      if ((journey.rungs ?? []).some((rung) => 'horizon' in rung)) faults.push(`${holder} has a horizon, and a ladder has a top.`)
    }
    for (const tie of spec.ties ?? []) {
      const said = `${named} have the tie '${tie.name}', which`
      for (const end of [tie.from, tie.to]) if (!idea.journeys.some((id) => id === end)) faults.push(`${said} names the journey '${end}', which the idea does not show.`)
      if (tie.from === tie.to) faults.push(`${said} ties a ladder to itself.`)
      if (!(tie.rate > 0)) faults.push(`${said} has a rate of ${tie.rate}, which is not above 0.`)
    }
    return faults
  },
  layout(spec, journeys, view) {
    const { at, span } = view
    const perPower = perPowerOf(span)
    const laid = journeys.map((journey, place) => ladderOf(journey, span, (place - (journeys.length - 1) / 2) * Math.max(apart * perPower, leastApart), place < journeys.length / 2 && journeys.length > 1 ? -1 : 1))
    // A place in powers of ten above home, in pixels along the view
    const along = (above: number): number => (above - at) * perPower + span / 2
    const half = span / 2 / perPower

    const ties: TieLine[] = []
    for (const tie of spec.ties ?? []) {
      const from = laid.find((ladder) => ladder.journey === tie.from)
      const to = laid.find((ladder) => ladder.journey === tie.to)
      if (!from || !to || !(tie.rate > 0)) continue
      // Every line of a tie drops as far: what the rate comes to in powers of ten, between two ladders level at
      // home
      const lands = placeOn(crossing(1, tie.rate), 1)
      const drop = to.home - from.home - lands
      // Only the lines that cross the view: those that leave from inside it, and those that leave from as far
      // past either edge as a line drops
      const lowest = Math.max(Math.ceil(from.foot), Math.ceil(from.home + at - half + Math.min(0, drop)))
      const highest = Math.min(Math.floor(from.top), Math.floor(from.home + at + half + Math.max(0, drop)))
      for (let power = lowest; power <= highest; power++) {
        const landing = power + lands
        if (landing < to.foot || landing > to.top) continue
        ties.push({ name: tie.name, from: power, to: landing, drop, fromX: from.x, fromAt: along(power - from.home), toX: to.x, toAt: along(landing - to.home) })
      }
    }

    return {
      at,
      span,
      perPower,
      least: Math.min(...laid.map((ladder) => ladder.foot - ladder.home)),
      most: Math.max(...laid.map((ladder) => ladder.top - ladder.home)),
      ladders: laid,
      ties,
    }
  },
}
