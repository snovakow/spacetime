import { useEffect, useMemo, useRef } from 'react'
import { useStore } from 'zustand'
import { courseLength } from '../../rules/phases/advance.ts'
import type { Host } from '../host.ts'
import './hud.css'

// The progress: a bar that runs along the level's course, with the mass's mark on it, a mark at a turn, and a
// mark for each front behind the mass, set as far behind the mass's mark as the front stands behind the mass; and
// under it a meter of the count against critical mass, with a mark at each star's count. What moves is written
// from the one frame, never through React state, and to make nothing in a frame each is written as one of a fixed
// number of steps whose text is made once, and only when its step changes

// The steps a bar is written in: a pixel or less on any bar a phone's width holds
const steps = 500
const scales = Array.from({ length: steps + 1 }, (_, step) => `scaleX(${step / steps})`)
const lefts = Array.from({ length: steps + 1 }, (_, step) => `${(100 * step) / steps}%`)
const stepOf = (share: number): number => Math.round(Math.max(0, Math.min(1, share)) * steps)
// What a front's mark writes where it is not shown
const unshown = -1

export function Progress({ host }: { host: Host }) {
  const run = useStore(host.store, (state) => state.run)
  const fill = useRef<HTMLDivElement>(null)
  const mass = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const fronts = useRef<(HTMLDivElement | null)[]>([])
  // What stands still for a run: where the turn is along the course, where the stars stand on the meter, and
  // which hazards are fronts
  const layout = useMemo(() => {
    if (!run) return null
    const play = run.level.play
    const length = courseLength(play)
    const [second, critical] = play.stars
    const frontAt: number[] = []
    for (const [place, hazard] of (play.hazards ?? []).entries()) if (hazard.kind === 'front') frontAt.push(place)
    return { length, turn: play.turn ? play.turn.at / length : null, second: second / critical, critical, fronts: frontAt }
  }, [run])

  useEffect(() => {
    if (!layout) return () => {}
    // The step each was last written at
    const written = new Int32Array(3 + layout.fronts.length).fill(unshown - 1)
    return host.onFrame((view) => {
      const playing = view.run
      if (!playing) return
      const along = stepOf(playing.progress)
      if (written[0] !== along) {
        written[0] = along
        if (fill.current) fill.current.style.transform = scales[along]
        if (mass.current) mass.current.style.left = lefts[along]
      }
      const full = stepOf(playing.count / layout.critical)
      if (written[1] !== full) {
        written[1] = full
        if (meter.current) meter.current.style.transform = scales[full]
      }
      const world = playing.world
      for (let at = 0; at < layout.fronts.length; at++) {
        const hazard = world.hazards[layout.fronts[at]]
        const behind = (world.centre.s - hazard.s) * world.heading
        const step = hazard.stage === 'done' || behind < 0 ? unshown : stepOf(playing.progress - behind / layout.length)
        if (written[3 + at] === step) continue
        written[3 + at] = step
        const mark = fronts.current[at]
        if (!mark) continue
        mark.hidden = step === unshown
        if (step !== unshown) mark.style.left = lefts[step]
      }
    })
  }, [host, layout])

  if (!layout) return null
  return (
    <div className="progress">
      <div className="course">
        <div className="course-fill" ref={fill} />
        {layout.turn !== null && <div className="course-turn" style={{ left: `${100 * layout.turn}%` }} />}
        {layout.fronts.map((place, at) => (
          <div
            key={place}
            className="course-front"
            hidden
            ref={(element) => {
              fronts.current[at] = element
            }}
          />
        ))}
        <div className="course-mass" ref={mass} />
      </div>
      <div className="meter">
        <div className="meter-fill" ref={meter} />
        <div className="meter-star" style={{ left: `${100 * layout.second}%` }} />
        <div className="meter-star critical" style={{ left: '100%' }} />
      </div>
    </div>
  )
}
