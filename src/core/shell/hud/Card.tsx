import { useMemo } from 'react'
import { useStore } from 'zustand'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import { Coordinates } from './Coordinates.tsx'
import { DialLines } from './DialLines.tsx'
import { Stars } from './Result.tsx'
import './hud.css'

// A level's card: its name, its place on the game's axes, the one line that teaches it, what a journey's dials
// come to at its clock, and the stars and best count saved for it. A press of its button starts the level, and
// is the press that lets sound start
export function Card({ host }: { host: Host }) {
  const id = useStore(host.store, (state) => state.level)
  const progress = useStore(host.store, (state) => state.progress)
  const words = useMemo(() => createWords(host.game.words), [host])
  const level = useMemo(() => host.game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === id) ?? null, [host, id])
  if (!level) return null
  const standing = Object.hasOwn(progress.levels, level.id) ? progress.levels[level.id] : null

  return (
    <div className="screen card">
      <h1 className="card-name">{level.name}</h1>
      <Coordinates host={host} />
      {level.line !== undefined && <p className="card-line">{level.line}</p>}
      <DialLines host={host} />
      {standing && (
        <p className="card-standing">
          <Stars count={standing.stars} label={`${standing.stars} ${words('starsOf', 'of 3 stars')}`} />
          <span className="card-best">
            {words('best', 'Best')} {standing.best}
          </span>
        </p>
      )}
      <div className="actions">
        <button type="button" className="start" autoFocus onClick={() => host.actions.start()}>
          {words('start', 'Play')}
        </button>
      </div>
    </div>
  )
}
