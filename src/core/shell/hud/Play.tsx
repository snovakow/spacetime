import { useMemo } from 'react'
import { useStore } from 'zustand'
import type { Host } from '../host.ts'
import { createWords } from '../words.ts'
import { Coordinates } from './Coordinates.tsx'
import { Count } from './Count.tsx'
import { Dials } from './Dials.tsx'
import { Hint } from './Hint.tsx'
import { Pace } from './Pace.tsx'
import { Progress } from './Progress.tsx'

// The play HUD, laid over the stage while a run is in play: the count, the progress, the coordinates, the pace,
// the dials and the first-time hint, each of which writes itself from the one frame, and the pause button. It is
// beside the Canvas and not in it, and lets every press through to the stage but its own button's
export function Play({ host }: { host: Host }) {
  const screen = useStore(host.store, (state) => state.screen)
  const words = useMemo(() => createWords(host.game.words), [host])
  return (
    <div className="hud">
      <Count host={host} />
      <Progress host={host} />
      <Coordinates host={host} />
      <Pace host={host} />
      <Dials host={host} />
      <Hint host={host} />
      {screen === 'playing' && (
        <button type="button" className="pause" aria-label={words('pause', 'Pause')} onClick={() => host.actions.pause()}>
          <span aria-hidden="true">II</span>
        </button>
      )}
    </div>
  )
}
