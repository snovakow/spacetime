import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Game } from './Game.tsx'
import { openHost } from './host.ts'
import type { HostOptions } from './host.ts'
import './shell.css'

// Puts a game on a page: it makes the host, and draws the game inside the element it is handed. With the debug
// flag the panel is loaded first, and renders outside StrictMode, whose second run of a folder's effects pins the
// folder at its first height; being in place first, it is the one panel the debug view's controls find
export const mount: (options: HostOptions & { readonly root: HTMLElement }) => void = (options) => {
  void (async () => {
    const host = await openHost(options)
    const debug = host.flags.debug ? await import('./debug/Debug.tsx') : null
    createRoot(options.root).render(
      <>
        {debug && <debug.DebugPanel />}
        <StrictMode>
          <Game host={host} />
        </StrictMode>
      </>,
    )
  })()
}
