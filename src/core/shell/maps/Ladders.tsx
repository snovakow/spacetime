import type { ReactElement } from 'react'
import { useStore } from 'zustand'
import type { Journey } from '../../game/journey.ts'
import type { LaddersLayout } from '../../game/maps/ladders.ts'
import type { Idea } from '../../game/manifest.ts'
import { maps } from '../../game/registry.ts'
import { levelOpen } from '../../game/unlock.ts'
import { isBuilt } from '../../rules/level.ts'
import { sayPower } from '../../scale/format.ts'
import type { Host } from '../host.ts'
import { drawLadder } from './ladder.ts'
import type { Chart } from './MapView.tsx'

// A pair of ladders, drawn up the screen about its middle: each ladder through the one function that draws a
// ladder, and the lines of each tie between them. The names are words on the page, placed as the view moves: a
// ladder's levels, marks and stretches on its own side, and a power of ten at each of its lines, on the other.
//
// It writes data-light as the view moves: for each line of a tie in view, the power of ten it leaves, the powers
// it drops, the power it lands on, and its two ends in pixels along the view from its trailing edge

// The most powers of ten of one ladder that are named in a view, which holds twelve and part of another
const named = 14
// How far a ladder's words stand from its rail, past the hands on it, in pixels
const clear = 34
// The room a mark's name is given beside its hand, in pixels, and how far it is lifted over the hand where there
// is less
const roomy = 130
const lifted = 22
// How far down the view a ladder's own name stands, under the map's
const nameAt = 76

const tieColour = 'rgba(255, 213, 74, 0.55)'

const round = (value: number): number => Math.round(value * 100) / 100

// The journeys a pair of ladders shows, in the idea's order, and its map's own data, where the idea's map is one
function shownBy(host: Host, idea: Idea) {
  const spec = idea.map?.kind === 'ladders' ? idea.map : null
  const journeys = idea.journeys.flatMap((id): Journey[] => host.game.journeys.filter((one) => one.id === id))
  return spec && journeys.length > 0 ? { spec, journeys } : null
}

// The ladders' words: a power of ten for each line in view, each journey's name, and the names of its stretches,
// marks and levels. A level is a button that opens its card. Each is placed by the chart, by the name it carries
// here: a journey's id is part of it, since two ladders may each name a mark the same
export function Ladders({ host, idea }: { host: Host; idea: Idea }): ReactElement | null {
  const progress = useStore(host.store, (state) => state.progress)
  const shown = shownBy(host, idea)
  if (!shown) return null
  return (
    <>
      {shown.journeys.map((journey, which) => (
        <div key={journey.id}>
          {Array.from({ length: named }, (_, slot) => (
            <p key={slot} className="map-word power" hidden data-word={`power.${which}.${slot}`} />
          ))}
          <p className="map-word journey" hidden data-word={`journey.${journey.id}`}>
            {journey.name}
          </p>
          {journey.rungs?.map((rung) =>
            'horizon' in rung ? null : (
              <p key={rung.id} className="map-word rung" hidden data-word={`rung.${journey.id}.${rung.id}`}>
                {rung.name}
              </p>
            ),
          )}
          {journey.marks?.map((mark) =>
            mark.source === undefined ? null : (
              <p key={mark.id} className="map-word mark" hidden data-word={`mark.${journey.id}.${mark.id}`}>
                {mark.name}
              </p>
            ),
          )}
          {journey.levels.map((level) => (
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
          ))}
        </div>
      ))}
    </>
  )
}

// How a pair of ladders is drawn
Ladders.chart = (host: Host, idea: Idea): Chart | null => {
  const shown = shownBy(host, idea)
  if (!shown) return null
  const { spec, journeys } = shown
  const first = maps.ladders.layout(spec, journeys, { at: 0, span: 1, tick: 0 })
  let laid: LaddersLayout | null = null
  // How tall a power is drawn is the layout's to say, and is asked once for each length the view takes
  let measured = 0
  let perPower = 1
  const set = (name: string, value: string | number): void => host.readout.set(name, value)

  return {
    // It opens level at home
    start: 0,
    least: first.least,
    most: first.most,
    perPixel(span) {
      if (span !== measured) {
        measured = span
        perPower = maps.ladders.layout(spec, [], { at: 0, span, tick: 0 }).perPower
      }
      return 1 / perPower
    },
    lay(at, width, span, place) {
      const layout = maps.ladders.layout(spec, journeys, { at, span, tick: 0 })
      laid = layout
      const middle = width / 2
      const half = span / 2
      layout.ladders.forEach((ladder, which) => {
        const focus = at + ladder.home
        const down = (power: number): number => half - (power - focus) * ladder.perPower
        const inView = (power: number): boolean => down(power) >= 0 && down(power) <= span
        const out = middle + ladder.x + ladder.side * clear
        const edge = ladder.side < 0 ? 'right' : 'left'
        for (const level of ladder.levels) place(`level.${level.id}`, out, down(level.at), edge, inView(level.at))
        // A mark's name stands past its hand, or, where the map is too narrow for that, over the hand at the map's
        // edge
        const past = out + ladder.side * 22
        const narrow = (ladder.side < 0 ? past : width - past) < roomy
        for (const mark of ladder.marks) place(`mark.${ladder.journey}.${mark.id}`, narrow ? (ladder.side < 0 ? 8 : width - 8) : past, down(mark.at) - (narrow ? lifted : 0), narrow ? (ladder.side < 0 ? 'left' : 'right') : edge, inView(mark.at))
        for (const rung of ladder.rungs) {
          // A stretch is named at the middle of as much of it as the view holds, at the edge of the map
          const from = Math.min(span, down(rung.from))
          const to = Math.max(0, down(rung.to))
          place(`rung.${ladder.journey}.${rung.id}`, ladder.side < 0 ? 10 : width - 10, (from + to) / 2, ladder.side < 0 ? 'left' : 'right', from > to)
        }
        place(`journey.${ladder.journey}`, middle + ladder.x, nameAt, 'middle')
        // A power of ten is named at each line in view, on the side away from the ladder's own words
        const lowest = Math.max(Math.ceil(ladder.foot), Math.ceil(focus - half / ladder.perPower))
        for (let slot = 0; slot < named; slot++) {
          const power = lowest + slot
          const seen = power <= ladder.top && inView(power)
          place(`power.${which}.${slot}`, middle + ladder.x - ladder.side * clear, down(power), ladder.side < 0 ? 'left' : 'right', seen, seen ? sayPower(power) : undefined)
        }
      })
      host.readout.set('light', JSON.stringify(layout.ties.map((tie) => [tie.from, round(tie.drop), round(tie.to), round(tie.fromAt), round(tie.toAt)])))
      // A level or a mark is in view where it stands within half the view of the focus
      const along = (power: number, home: number): number => (power - at - home) * layout.perPower + half
      return {
        levels: layout.ladders.flatMap((ladder) => ladder.levels.filter((level) => along(level.at, ladder.home) >= 0 && along(level.at, ladder.home) <= span).map((level) => [level.id, round(along(level.at, ladder.home))] as const)),
        marks: layout.ladders.flatMap((ladder) => ladder.marks.filter((mark) => along(mark.at, ladder.home) >= 0 && along(mark.at, ladder.home) <= span).map((mark) => [mark.id, round(along(mark.at, ladder.home))] as const)),
        horizon: null,
        also: { perPower: round(layout.perPower) },
      }
    },
    draw(context, width, span, tick) {
      if (!laid) return
      context.translate(width / 2, 0)
      // The ties first, so that the ladders and their hands stand over them
      context.lineWidth = 1.5
      context.strokeStyle = tieColour
      context.beginPath()
      for (let place = 0; place < laid.ties.length; place++) {
        const tie = laid.ties[place]
        context.moveTo(tie.fromX, span - tie.fromAt)
        context.lineTo(tie.toX, span - tie.toAt)
      }
      context.stroke()
      for (let place = 0; place < laid.ladders.length; place++) drawLadder(context, laid.ladders[place], laid.at + laid.ladders[place].home, tick, set)
    },
  }
}
