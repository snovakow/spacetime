import { isBuilt } from '../../rules/level.ts'
import type { MapKind } from './map.ts'

// A timeline is the map of one journey whose axis is a date, in years from today with the past below zero. It is
// measured in screens, a screen being as long as the view, in three stretches. Up to today it is true to scale,
// so many years a screen. Then comes the lens, which holds the last of those years again and the first to come,
// by powers of ten of years from today, each power as wide as the next; a date within a year of today stands at
// today. Past the lens it has no end: each screen is one power of ten of years further on

export interface TimelineSpec {
  // The years a screen holds, up to today
  readonly perScreen: number
  // The lens: from and to in years from today, the past below zero, each a power of ten of years, and the screens
  // it takes
  readonly lens: { readonly from: number; readonly to: number; readonly screens: number }
  // How it goes on past the lens
  readonly beyond: 'powers'
}

// A line across the timeline: one that counts years, at a screen's edge or a tenth of one, or one at a power of
// ten of years from today, back or on. Past the lens a date is kept as its power alone, since a count of years
// runs out of numbers a few hundred screens on
export interface TimelineLine {
  readonly at: number
  // Years from today, where it counts them, and otherwise the power of ten of years from today it stands at
  readonly years: number | null
  readonly power: number | null
  // Whether that power lies back from today
  readonly back: boolean
  // A screen's edge, or the edge of the lens
  readonly edge: boolean
}

// What of a timeline is in view. Every place is in pixels along the view, from its trailing edge, where the past
// is, towards its leading edge
export interface TimelineLayout {
  readonly journey: string
  // Where the view stands, in screens from today at its middle, and how long it is, in pixels
  readonly at: number
  readonly span: number
  // The least the view may stand at, where the timeline begins at its trailing edge
  readonly least: number
  // Where the timeline begins and where today stands, in view or not, and the two ends of the lens
  readonly start: number
  readonly today: number
  readonly lens: { readonly from: number; readonly to: number }
  readonly lines: readonly TimelineLine[]
  // The named stretches that reach into view, each from where it begins to where it ends, in view or not
  readonly rungs: readonly { readonly id: string; readonly name: string; readonly from: number; readonly to: number }[]
  readonly marks: readonly { readonly id: string; readonly name: string; readonly at: number; readonly line?: string }[]
  readonly levels: readonly { readonly id: string; readonly name: string; readonly at: number; readonly built: boolean }[]
  // The stretch that is a horizon: a mark that keeps one distance from the leading edge wherever the view stands
  readonly horizon: { readonly id: string; readonly name: string; readonly at: number; readonly fromEdge: number } | null
}

// How far the horizon stands from the leading edge, as a share of the view: clear of whatever a page lays over
// that edge
const horizonInset = 0.14

// How many powers of ten of years the lens holds, back from today and on from it
const powersOf = (spec: TimelineSpec): { back: number; on: number } => ({ back: Math.log10(-spec.lens.from), on: Math.log10(spec.lens.to) })

// Where a date stands along the timeline, in screens from today
export function screenOf(spec: TimelineSpec, years: number): number {
  const { back, on } = powersOf(spec)
  if (years < spec.lens.from) return years / spec.perScreen
  const each = spec.lens.screens / (back + on)
  if (years > spec.lens.to) return spec.lens.screens + Math.log10(years) - on
  if (years <= -1) return (back - Math.log10(-years)) * each
  if (years >= 1) return (back + Math.log10(years)) * each
  return back * each
}

export const timeline: MapKind<TimelineSpec, TimelineLayout> = {
  built: true,
  tuning: {},
  validate(spec, idea, manifest) {
    const faults: string[] = []
    const named = `The timeline of the idea '${idea.id}'`
    if (!(spec.perScreen > 0)) faults.push(`${named} holds ${spec.perScreen} years a screen, which is not above 0.`)
    if (!(spec.lens.from <= -1 && spec.lens.to >= 1)) faults.push(`${named} has a lens from ${spec.lens.from} to ${spec.lens.to} years, which does not reach a year back and a year on.`)
    else if (!Number.isInteger(Math.log10(-spec.lens.from)) || !Number.isInteger(Math.log10(spec.lens.to))) faults.push(`${named} has a lens from ${spec.lens.from} to ${spec.lens.to} years, which are not both powers of ten.`)
    if (!(spec.lens.screens > 0)) faults.push(`${named} has a lens of ${spec.lens.screens} screens, which is not above 0.`)
    if (idea.journeys.length !== 1) faults.push(`${named} shows ${idea.journeys.length} journeys, and a timeline is one journey's.`)
    for (const id of idea.journeys) {
      const journey = manifest.journeys.find((one) => one.id === id)
      if (!journey) continue
      const holder = `${named} shows the journey '${id}', which`
      if (journey.along === undefined) faults.push(`${holder} stands on no axis.`)
      if (!journey.span) faults.push(`${holder} has no span.`)
      else if (!(journey.span.from < 0)) faults.push(`${holder} begins at ${journey.span.from} years from today, which is not in the past.`)
      if ((journey.rungs ?? []).filter((rung) => 'horizon' in rung).length > 1) faults.push(`${holder} has more than one horizon.`)
    }
    return faults
  },
  layout(spec, journeys, view) {
    const { at, span } = view
    const [journey] = journeys
    const { back, on } = powersOf(spec)
    const each = spec.lens.screens / (back + on)
    // A place in screens from today, in pixels along the view
    const along = (screen: number): number => (screen - at) * span + span / 2
    const placed = (years: number): number => along(screenOf(spec, years))
    const inView = (place: number): boolean => place >= 0 && place <= span
    const first = journey?.span ? screenOf(spec, journey.span.from) : 0

    // The lines, each stretch from the first of its own that is in view to the last, so that a view a hundred
    // screens on is laid out in the time one at the beginning is
    const lines: TimelineLine[] = []
    const low = at - 0.5
    const high = at + 0.5
    for (let tenth = Math.max(Math.ceil(low * 10), Math.ceil(first * 10)); tenth < 0 && tenth <= high * 10; tenth++) {
      lines.push({ at: along(tenth / 10), years: (tenth / 10) * spec.perScreen, power: null, back: true, edge: tenth % 10 === 0 })
    }
    for (let power = Math.max(0, Math.ceil(low / each)); power <= back + on && power * each <= high; power++) {
      lines.push({ at: along(power * each), years: null, power: Math.abs(back - power), back: power < back, edge: power === 0 || power === back + on })
    }
    for (let screen = Math.max(1, Math.ceil(low - spec.lens.screens)); screen <= high - spec.lens.screens; screen++) {
      lines.push({ at: along(spec.lens.screens + screen), years: null, power: on + screen, back: false, edge: true })
    }

    const axis = journey?.along
    const rungs: { id: string; name: string; from: number; to: number }[] = []
    let horizon: TimelineLayout['horizon'] = null
    for (const rung of journey?.rungs ?? []) {
      if ('horizon' in rung) horizon = { id: rung.id, name: rung.name, at: span * (1 - horizonInset), fromEdge: span * horizonInset }
      else if (placed(rung.from) <= span && placed(rung.to) >= 0) rungs.push({ id: rung.id, name: rung.name, from: placed(rung.from), to: placed(rung.to) })
    }
    const marks: { id: string; name: string; at: number; line?: string }[] = []
    for (const mark of journey?.marks ?? []) {
      // A mark with no source is not drawn
      if (mark.source === undefined || !inView(placed(mark.at))) continue
      marks.push(mark.line === undefined ? { id: mark.id, name: mark.name, at: placed(mark.at) } : { id: mark.id, name: mark.name, at: placed(mark.at), line: mark.line })
    }
    const levels: { id: string; name: string; at: number; built: boolean }[] = []
    for (const level of journey?.levels ?? []) {
      const date = axis !== undefined && level.place && Object.hasOwn(level.place, axis) ? level.place[axis] : undefined
      if (date !== undefined && inView(placed(date))) levels.push({ id: level.id, name: level.name, at: placed(date), built: isBuilt(level) })
    }

    return {
      journey: journey?.id ?? '',
      at,
      span,
      least: first + 0.5,
      start: along(first),
      today: placed(0),
      lens: { from: along(0), to: along(spec.lens.screens) },
      lines,
      rungs,
      marks,
      levels,
      horizon,
    }
  },
}
