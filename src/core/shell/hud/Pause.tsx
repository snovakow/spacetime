import { useMemo } from 'react'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import { Settings } from './Settings.tsx'
import './hud.css'

// The pause screen: Resume, Retry and the settings. It is on the page only while a run is paused, so Esc and P,
// which pause and resume, and the tab being hidden, which pauses, are listened for by the level's actions
export function Pause({ host }: { host: Host }) {
  const words = useMemo(() => createWords(host.game.words), [host])
  return (
    <div className="screen paused">
      <h2>{words('paused', 'Paused')}</h2>
      <Settings host={host} />
      <div className="actions">
        <button type="button" className="resume" autoFocus onClick={() => host.actions.resume()}>
          {words('resume', 'Resume')}
        </button>
        <button type="button" className="retry" onClick={() => host.actions.retry()}>
          {words('retry', 'Retry')}
        </button>
      </div>
    </div>
  )
}
