import type { ReactElement } from 'react'
import { useStore } from 'zustand'
import type { TimelineLayout, TimelineLine } from '../../game/maps/timeline.ts'
import type { Idea } from '../../game/manifest.ts'
import { maps } from '../../game/registry.ts'
import { endingOpen, levelOpen } from '../../game/unlock.ts'
import { isBuilt } from '../../rules/level.ts'
import { sayPower, sayYears } from '../../scale/format.ts'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import type { Chart } from './MapView.tsx'

// A timeline, drawn up the screen: the past at the bottom and what is to come at the top, so that the leading
// edge of the view is its top. The line and what stands on it are drawn on the canvas, only what is in view, and
// the names are words on the page, placed as the view moves: the journey's levels and marks to the right of the
// line, its named stretches at the right edge, and a date at each line that carries one to the left

// Where the line stands across the view, as a share of its width
const lineAt = 0.4
// The most lines of a view that carry a date: a screen holds eleven at the most
const dated = 12
// A power of ten of years past this is said as a power, since a number no longer holds the count
const countable = 15

const line = 'rgba(255, 255, 255, 0.5)'
const faint = 'rgba(255, 255, 255, 0.28)'
const bright = '#ffffff'
const gold = '#ffd54a'
const ground = '#05060a'

const round = (value: number): number => Math.round(value * 100) / 100

// The journey a timeline shows, and its map's own data, where the idea's map is a timeline
function shownBy(host: Host, idea: Idea) {
  const spec = idea.map?.kind === 'timeline' ? idea.map : null
  const journey = host.game.journeys.find((one) => one.id === idea.journeys[0]) ?? null
  return spec && journey ? { spec, journey } : null
}

// A timeline's words: a date for each line that carries one, and the names of the journey's stretches, marks and
// levels, with its horizon. A level is a button that opens its card, and the horizon one that plays the journey's
// ending once that is open. Each is placed by the chart, by the name it carries here
export function Timeline({ host, idea }: { host: Host; idea: Idea }): ReactElement | null {
  const progress = useStore(host.store, (state) => state.progress)
  const shown = shownBy(host, idea)
  if (!shown) return null
  const { journey } = shown
  const axis = journey.along
  const horizon = journey.rungs?.find((rung) => 'horizon' in rung)
  return (
    <>
      {Array.from({ length: dated }, (_, slot) => (
        <p key={slot} className="map-word power" hidden data-word={`date.${slot}`} />
      ))}
      {journey.rungs?.map((rung) =>
        'horizon' in rung ? null : (
          <p key={rung.id} className="map-word rung" hidden data-word={`rung.${rung.id}`}>
            {rung.name}
          </p>
        ),
      )}
      {journey.marks?.map((mark) =>
        mark.source === undefined ? null : (
          <p key={mark.id} className="map-word mark" hidden data-word={`mark.${mark.id}`}>
            {mark.name}
          </p>
        ),
      )}
      {journey.levels.map((level) =>
        axis === undefined || !level.place || !Object.hasOwn(level.place, axis) ? null : (
          <button
            key={level.id}
            type="button"
            className={levelOpen(host.game, level.id, progress) ? 'map-word level' : 'map-word level locked'}
            hidden
            disabled={!isBuilt(level)}
            data-word={`level.${level.id}`}
            onClick={() => host.actions.open(level.id)}
          >
            {level.name}
          </button>
        ),
      )}
      {horizon && (
        <button type="button" className="map-word horizon" hidden disabled={!journey.ending || !endingOpen(journey, progress)} data-word="horizon" onClick={() => host.actions.ending(journey.id)}>
          {horizon.name}
        </button>
      )}
    </>
  )
}

// How a timeline is drawn
Timeline.chart = (host: Host, idea: Idea): Chart | null => {
  const shown = shownBy(host, idea)
  if (!shown) return null
  const { spec, journey } = shown
  const words = createWords(host.game.words)
  const journeys = [journey]
  const axis = journey.along !== undefined && host.game.axes && Object.hasOwn(host.game.axes, journey.along) ? host.game.axes[journey.along] : null
  let laid: TimelineLayout | null = null

  // The date at a line, in the game's own words for a date where it has them. Only a screen's edge is dated
  // where the lines count years, and every line where they stand a power of ten apart
  const dateOf = (one: TimelineLine): string => {
    if (one.years !== null) return !one.edge ? '' : axis ? axis.format(one.years) : `${sayYears(one.years)} ${words('ago', 'ago')}`
    const power = one.power ?? 0
    if (power === 0) return words('today', 'Today')
    if (axis && power < countable) return axis.format(one.back ? -(10 ** power) : 10 ** power)
    const years = power < countable ? sayYears(10 ** power) : `${sayPower(power)} ${words('years', 'years')}`
    return one.back ? `${years} ${words('ago', 'ago')}` : `${words('in', 'in')} ${years}`
  }

  return {
    // It opens on the lens, which then fills the view
    start: spec.lens.screens / 2,
    least: maps.timeline.layout(spec, journeys, { at: 0, span: 1, tick: 0 }).least,
    most: null,
    perPixel: (span) => 1 / span,
    lay(at, width, span, place) {
      const layout = maps.timeline.layout(spec, journeys, { at, span, tick: 0 })
      laid = layout
      const x = Math.round(width * lineAt)
      for (const level of journey.levels) {
        const placed = layout.levels.find((one) => one.id === level.id)
        place(`level.${level.id}`, x + 18, placed ? span - placed.at : 0, 'left', placed !== undefined)
      }
      for (const mark of journey.marks ?? []) {
        const placed = layout.marks.find((one) => one.id === mark.id)
        place(`mark.${mark.id}`, x + 18, placed ? span - placed.at : 0, 'left', placed !== undefined)
      }
      for (const rung of journey.rungs ?? []) {
        // A stretch is named at the middle of as much of it as the view holds
        const placed = layout.rungs.find((one) => one.id === rung.id)
        place(`rung.${rung.id}`, width - 12, placed ? span - (Math.max(0, placed.from) + Math.min(span, placed.to)) / 2 : 0, 'right', placed !== undefined)
      }
      for (let slot = 0; slot < dated; slot++) {
        const one = slot < layout.lines.length ? layout.lines[slot] : null
        const text = one ? dateOf(one) : ''
        place(`date.${slot}`, x - 24, one ? span - one.at : 0, 'right', text !== '', text)
      }
      place('horizon', x + 18, layout.horizon ? span - layout.horizon.at : 0, 'left', layout.horizon !== null)
      return {
        levels: layout.levels.map((level) => [level.id, round(level.at)] as const),
        marks: layout.marks.map((mark) => [mark.id, round(mark.at)] as const),
        horizon: layout.horizon ? round(layout.horizon.fromEdge) : null,
        also: { start: round(layout.start), reached: round(layout.lens.from), today: round(layout.today) },
      }
    },
    draw(context, width, span) {
      if (!laid) return
      const x = Math.round(width * lineAt)
      // The lens, as a lighter band across the view
      const lensTop = Math.max(0, span - laid.lens.to)
      const lensFoot = Math.min(span, span - laid.lens.from)
      if (lensFoot > lensTop) {
        context.fillStyle = 'rgba(255, 255, 255, 0.06)'
        context.fillRect(0, lensTop, width, lensFoot - lensTop)
      }
      // The line, from where the timeline begins, and on past the top of the view: it has no end
      const foot = Math.min(span, span - laid.start)
      if (foot > 0) {
        context.fillStyle = line
        context.fillRect(x - 1, 0, 2, foot)
      }
      for (let place = 0; place < laid.lines.length; place++) {
        const one = laid.lines[place]
        const reach = one.edge ? 18 : one.power !== null ? 12 : 6
        context.fillStyle = one.edge || one.power !== null ? line : faint
        context.fillRect(x - reach, span - one.at - 1, 2 * reach, 2)
      }
      // Today, under the lens
      if (laid.today >= 0 && laid.today <= span) {
        context.fillStyle = gold
        context.fillRect(x - 22, span - laid.today - 1.5, 44, 3)
      }
      for (let place = 0; place < laid.marks.length; place++) {
        context.beginPath()
        context.arc(x, span - laid.marks[place].at, 5, 0, 2 * Math.PI)
        context.fillStyle = ground
        context.fill()
        context.lineWidth = 2
        context.strokeStyle = gold
        context.stroke()
      }
      for (let place = 0; place < laid.levels.length; place++) {
        const level = laid.levels[place]
        const y = span - level.at
        context.beginPath()
        context.moveTo(x, y - 7)
        context.lineTo(x + 7, y)
        context.lineTo(x, y + 7)
        context.lineTo(x - 7, y)
        context.closePath()
        context.fillStyle = level.built ? bright : ground
        context.fill()
        context.lineWidth = 2
        context.strokeStyle = bright
        context.stroke()
      }
      // The horizon, a light across the view that no scrolling brings nearer
      if (laid.horizon) {
        const y = span - laid.horizon.at
        context.globalAlpha = 0.25
        context.fillStyle = gold
        context.fillRect(0, y - 3, width, 6)
        context.globalAlpha = 1
        context.fillRect(0, y - 0.5, width, 1)
      }
    },
  }
}
