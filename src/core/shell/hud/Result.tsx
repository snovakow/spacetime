import { useMemo, useState } from 'react'
import { useStore } from 'zustand'
import { follows } from '../../game/unlock.ts'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import { nearestBinding } from './binding.ts'
import './hud.css'

// A level's stars, as three marks of which so many are lit, read aloud as a number
export function Stars({ count, label }: { count: number; label: string }) {
  return (
    <span className="stars" role="img" aria-label={label}>
      {[1, 2, 3].map((star) => (
        <span key={star} className={star <= count ? 'star won' : 'star'} aria-hidden="true">
          {star <= count ? '★' : '☆'}
        </span>
      ))}
    </span>
  )
}

// The result: on a finish, the stars, the count and the best count, with anything the journey's rules offer to
// keep, then Retry, and Next where something follows, a level or the journey's ending. On a loss, how near the
// mass came: how far along the level it got, at a boss what the boss had left, and where a binding that holds a
// set piece was hurt and not broken, what the nearest to breaking had left, with Retry alone. Its buttons sit
// low, under the thumb
export function Result({ host }: { host: Host }) {
  const run = useStore(host.store, (state) => state.run)
  const id = useStore(host.store, (state) => state.level)
  const progress = useStore(host.store, (state) => state.progress)
  const words = useMemo(() => createWords(host.game.words), [host])
  const offer = useMemo(() => (run?.result ? run.offer() : []), [run])
  const [kept, setKept] = useState<string | null>(null)
  const result = run?.result
  if (!run || !result) return null
  const following = id === null ? null : follows(host.game, id)
  const best = id !== null && Object.hasOwn(progress.levels, id) ? progress.levels[id].best : result.count
  const boss = run.world.boss
  const bossFull = boss ? (run.level.play.bosses?.[boss.index]?.health ?? 0) : 0
  // A loss came at the boss where the boss had been hurt or had an attack under way: one met on the road ahead
  // and never reached is no part of how near the mass came
  const met = boss !== null && boss.health > 0 && (boss.health < bossFull || boss.attack >= 0)
  const along = Math.floor(result.progress * 100)
  const binding = result.finished ? null : nearestBinding(run.level.play.blockers, run.world.blockers)
  const keep = (chosen: string): void => {
    setKept(chosen)
    host.actions.keep(chosen)
  }

  return (
    <div className="screen result" data-finished={result.finished ? 'true' : 'false'}>
      {result.finished ? (
        <>
          <Stars count={result.stars} label={`${result.stars} ${words('starsOf', 'of 3 stars')}`} />
          <p className="result-count">{result.count}</p>
          <p className="result-best">
            {words('best', 'Best')} {best}
          </p>
          {offer.length > 0 && (
            <div className="result-offer">
              <p>{words('keep', 'Keep one')}</p>
              {offer.map((one) => (
                <button key={one.id} type="button" className={kept === one.id ? 'chosen' : ''} aria-pressed={kept === one.id} onClick={() => keep(one.id)}>
                  {one.name}
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <h2 className="result-lost">{words('lost', 'Lost')}</h2>
          <p className="result-along">
            {words('gotAlong', 'The mass got')} {along}% {words('ofTheWay', 'of the way along')}.
          </p>
          {boss && met && (
            <p className="result-boss">
              {words('bossHad', 'The boss had')} {Math.ceil(boss.health)} {words('of', 'of')} {bossFull} {words('left', 'left')}.
            </p>
          )}
          {binding && (
            <p className="result-binding">
              {words('bindingHad', 'The binding had')} {binding.count} {words('of', 'of')} {binding.full} {words('left', 'left')}.
            </p>
          )}
        </>
      )}
      <div className="actions">
        <button type="button" className="retry" autoFocus onClick={() => host.actions.retry()}>
          {words('retry', 'Retry')}
        </button>
        {result.finished && following !== null && (
          <button type="button" className="next" onClick={() => host.actions.next()}>
            {words('next', 'Next')}
          </button>
        )}
      </div>
    </div>
  )
}
