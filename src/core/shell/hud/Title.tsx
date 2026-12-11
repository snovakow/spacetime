import { useMemo } from 'react'
import { useStore } from 'zustand'
import type { Journey } from '../../game/journey.ts'
import { nextOpen } from '../../game/unlock.ts'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import './hud.css'

// The title: the game's name and line, and its ideas, each a button to its map with the journeys it shows under
// it, each journey with its stars so far. A game with no ideas leads from its title to the card of its next open
// level
export function Title({ host }: { host: Host }) {
  const progress = useStore(host.store, (state) => state.progress)
  const words = useMemo(() => createWords(host.game.words), [host])
  const { game } = host
  const ideas = game.ideas ?? []
  const next = ideas.length === 0 ? nextOpen(game, progress) : null
  // The stars won across a journey's levels
  const starsOf = (journey: Journey): number => journey.levels.reduce((sum, level) => sum + (Object.hasOwn(progress.levels, level.id) ? progress.levels[level.id].stars : 0), 0)

  return (
    <div className="screen title">
      <h1 className="title-name">{game.title}</h1>
      {game.line !== undefined && <p className="title-line">{game.line}</p>}
      {ideas.length > 0 && (
        <div className="title-ideas">
          {ideas.map((idea) => (
            <button key={idea.id} type="button" className="title-idea" data-idea={idea.id} disabled={!idea.map} onClick={() => host.actions.toMap(idea.id)}>
              <span className="title-idea-name">{idea.name}</span>
              {idea.line !== undefined && <span className="title-idea-line">{idea.line}</span>}
              {idea.journeys.map((id) => {
                const journey = game.journeys.find((one) => one.id === id)
                if (!journey) return null
                const stars = starsOf(journey)
                return (
                  <span key={id} className="title-journey" data-journey={id}>
                    <span className="title-journey-name">{journey.name}</span>
                    {journey.line !== undefined && <span className="title-journey-line">{journey.line}</span>}
                    <span className="title-journey-stars" aria-label={`${stars} ${words('stars', 'stars')}`}>
                      ★ {stars}
                    </span>
                  </span>
                )
              })}
            </button>
          ))}
        </div>
      )}
      {next !== null && (
        <div className="actions">
          <button type="button" className="start" autoFocus onClick={() => host.actions.open(next)}>
            {words('start', 'Play')}
          </button>
        </div>
      )}
    </div>
  )
}
