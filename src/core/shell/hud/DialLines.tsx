import { useMemo } from 'react'
import { useStore } from 'zustand'
import { saySpan } from '../../scale/format.ts'
import { spanAtClock } from '../../scale/scale.ts'
import type { Manifest } from '../../game/manifest.ts'
import type { Host } from '../host.ts'
import './hud.css'

// The lines of a level's card, by the level's id: none where its journey has no dials or it has no clock
function linesOf(game: Manifest, id: string | null): readonly { id: string; name: string; span: string }[] {
  const journey = game.journeys.find((one) => one.levels.some((level) => level.id === id))
  const level = journey?.levels.find((one) => one.id === id)
  const dials = journey?.dials
  if (!journey || !dials || !level?.place || !Object.hasOwn(level.place, dials.clock)) return []
  const clock = level.place[dials.clock]
  if (!(clock > 0)) return []
  const lines: { id: string; name: string; span: string }[] = []
  for (const name of dials.marks) {
    const mark = journey.marks?.find((one) => one.id === name)
    if (mark) lines.push({ id: mark.id, name: mark.name, span: saySpan(spanAtClock(mark.at, clock)) })
  }
  return lines
}

// On the card of a level whose journey has dials, a line for each: what the span of one of the journey's marks
// comes to at the level's clock, in seconds of play, as a heartbeat comes to some 32,000 years at a picosecond to
// the second. Each is computed from the clock and the mark, never written by hand, and one too short to see in
// play is said so
export function DialLines({ host }: { host: Host }) {
  const id = useStore(host.store, (state) => state.level)
  const lines = useMemo(() => linesOf(host.game, id), [host, id])

  if (lines.length === 0) return null
  return (
    <dl className="dial-lines">
      {lines.map((line) => (
        <div key={line.id} className="dial-line" data-mark={line.id}>
          <dt>{line.name}</dt>
          <dd>{line.span}</dd>
        </div>
      ))}
    </dl>
  )
}
