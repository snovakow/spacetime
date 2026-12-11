import { useEffect, useMemo, useRef } from 'react'
import { useStore } from 'zustand'
import { shown } from '../../game/manifest.ts'
import { tickLength } from '../../rules/clock.ts'
import { courseLength } from '../../rules/phases/advance.ts'
import type { Host } from '../host.ts'
import './hud.css'

// A level's place on the game's axes, each by its name and in the axis's own words, in the order the game names
// them, with what its journey's rules show of what the level starts with, such as the traits it carries. On the
// card they stand still. In play, an axis that moves while a level plays, as a date does, says where it stands
// now and, beside that, how far it has moved since the level began, both in the axis's own words, so that a date
// moves on screen however small the level's clock: a minute at a second to the second is nothing in years.
//
// In play its words are written from the one frame, never through React state. To make nothing in a frame,
// what an axis says at each whole second of play is made once, as the run is first shown, and a frame writes
// one of those only when the whole second it stands in has changed

// The most seconds of play said ahead, as a share past the course's own length at its speed, and the least: a
// run that goes on longer keeps the last
const ahead = 4
const least = 120

export function Coordinates({ host }: { host: Host }) {
  const id = useStore(host.store, (state) => state.level)
  const journey = useStore(host.store, (state) => state.journey)
  const progress = useStore(host.store, (state) => state.progress)
  const run = useStore(host.store, (state) => state.run)
  const level = useMemo(() => host.game.journeys.flatMap((one) => one.levels).find((one) => one.id === id) ?? null, [host, id])
  const axes = useMemo(() => {
    const place = level?.place
    if (!place) return []
    return Object.entries(host.game.axes ?? {}).flatMap(([key, axis]) => (Object.hasOwn(place, key) ? [{ key, axis, at: place[key] }] : []))
  }, [host, level])
  const carried = useMemo(() => (journey !== null && level ? shown(host.game, journey, progress, undefined, level.id) : []), [host, journey, level, progress])

  // What each moving axis says at each whole second of the run in hand: where it stands, and how far it has moved
  const said = useMemo(() => {
    if (!run || !level?.place) return null
    const place = level.place
    const play = run.level.play
    const seconds = Math.max(least, Math.ceil((ahead * courseLength(play)) / play.speed))
    return axes.map(({ axis, at }) => {
      if (!axis.moved) return null
      const now: string[] = []
      const moved: string[] = []
      for (let second = 0; second <= seconds; second++) {
        const by = axis.moved(place, second)
        now.push(axis.format(at + by))
        moved.push(second === 0 || by === 0 ? '' : axis.format(by))
      }
      return { now, moved }
    })
  }, [run, level, axes])

  const nows = useRef<(HTMLElement | null)[]>([])
  const moves = useRef<(HTMLElement | null)[]>([])
  useEffect(() => {
    if (!said) return () => {}
    let written = -1
    return host.onFrame((view) => {
      if (!view.run) return
      const second = Math.max(0, Math.floor(view.run.tick * tickLength))
      if (second === written) return
      written = second
      for (let place = 0; place < said.length; place++) {
        const lines = said[place]
        if (!lines) continue
        const at = Math.min(second, lines.now.length - 1)
        const now = nows.current[place]
        const moved = moves.current[place]
        if (now && now.textContent !== lines.now[at]) now.textContent = lines.now[at]
        if (moved) {
          if (moved.textContent !== lines.moved[at]) moved.textContent = lines.moved[at]
          moved.hidden = lines.moved[at] === ''
        }
      }
    })
  }, [host, said])

  if (!level || (axes.length === 0 && carried.length === 0)) return null
  return (
    <div className={run ? 'coordinates playing' : 'coordinates'}>
      {axes.length > 0 && (
        <dl className="coordinates-axes">
          {axes.map(({ key, axis, at }, place) => (
            <div key={key} className="coordinate" data-axis={key}>
              <dt>{axis.name}</dt>
              <dd>
                <span
                  className="coordinate-now"
                  ref={(element) => {
                    nows.current[place] = element
                  }}
                >
                  {axis.format(at)}
                </span>
                {run && axis.moved && (
                  <span
                    className="coordinate-moved"
                    hidden
                    ref={(element) => {
                      moves.current[place] = element
                    }}
                  />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {carried.length > 0 && (
        <ul className="coordinates-carried">
          {carried.map((one) => (
            <li key={one.id} title={one.line}>
              {one.name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
