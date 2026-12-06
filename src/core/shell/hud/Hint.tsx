import { useEffect, useMemo, useRef } from 'react'
import { useStore } from 'zustand'
import type { Host } from '../host.ts'
import { stillMotion } from '../settings.ts'
import { createWords } from '../words.ts'
import './hud.css'

// The first-time hint for steering: a faint mark under the mass of a finger dragging across, or, where there is
// no touch, the keys that steer. It is shown until the player first steers, and only while the saved progress
// holds no finished level, so it is seen on a device until its first finish. A run the pilot steers has none.
// Whether the player has steered is read in the one frame, which hides it at once
export function Hint({ host }: { host: Host }) {
  const finished = useStore(host.store, (state) => Object.values(state.progress.levels).some((one) => one.stars > 0))
  const settings = useStore(host.store, (state) => state.settings)
  const words = useMemo(() => createWords(host.game.words), [host])
  const holder = useRef<HTMLDivElement>(null)
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0, [])
  const still = stillMotion(settings, host.flags.motion, matchMedia('(prefers-reduced-motion: reduce)').matches)
  const shown = !host.flags.pilot && !finished

  useEffect(() => {
    const element = holder.current
    if (!shown || !element) return () => {}
    let hidden = host.steer.steered
    element.hidden = hidden
    return host.onFrame(() => {
      const steered = host.steer.steered
      if (steered === hidden) return
      hidden = steered
      element.hidden = steered
    })
  }, [host, shown])

  if (!shown) return null
  return (
    <div className={still ? 'hint still' : 'hint'} ref={holder} role="note">
      {touch ? (
        <>
          <span className="hint-track" aria-hidden="true">
            <span className="hint-finger" />
          </span>
          <span className="hint-words">{words('hintDrag', 'Drag to steer')}</span>
        </>
      ) : (
        <span className="hint-words">{words('hintKeys', '← → or A D to steer')}</span>
      )}
    </div>
  )
}
