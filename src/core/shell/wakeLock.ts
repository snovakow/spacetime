import type { Follower } from './host.ts'
import type { Screen } from './store.ts'

// The wake lock keeps the screen on while something plays that is watched and not touched: a run, a passage, an
// ending. It is let go on every other screen, so a paused game lets the screen sleep. A browser lets go of it
// whenever the page is hidden, so it is asked for again as the page is shown. Where the browser has none, or
// will not give it, as on an address that is not secure, the screen sleeps as it would
const watched: ReadonlySet<Screen> = new Set(['playing', 'passage', 'ending'])

export const wakeLock: Follower = (host) => {
  const { store } = host
  if (!('wakeLock' in navigator)) return () => {}
  const lock = navigator.wakeLock
  let held: WakeLockSentinel | null = null
  let asking = false
  let wanted = watched.has(store.getState().screen)

  const ask = (): void => {
    if (!wanted || held || asking || document.visibilityState !== 'visible') return
    asking = true
    lock.request('screen').then(
      (sentinel) => {
        asking = false
        if (!wanted) {
          void sentinel.release()
          return
        }
        held = sentinel
        sentinel.addEventListener('release', () => {
          if (held === sentinel) held = null
        })
      },
      () => {
        asking = false
      },
    )
  }
  const letGo = (): void => {
    const sentinel = held
    held = null
    if (sentinel) void sentinel.release().catch(() => {})
  }

  const unsubscribe = store.subscribe((state) => {
    wanted = watched.has(state.screen)
    if (wanted) ask()
    else letGo()
  })
  const shown = (): void => ask()
  document.addEventListener('visibilitychange', shown)
  ask()
  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', shown)
    wanted = false
    letGo()
  }
}
