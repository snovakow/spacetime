import type { StoreApi } from 'zustand/vanilla'
import type { Readout } from './host.ts'
import type { GameState } from './store.ts'

// The read-out is what a headless check reads of the page: data- attributes on the stage's wrapper, each written
// at an event by the file that owns its value, never in every frame. This file writes them, and itself owns the
// six that say what the store holds

// A read-out that keeps every value set, so that a wrapper attached late, or again, is written whole
export function createReadout(): Readout {
  const values = new Map<string, string>()
  let wrapper: HTMLElement | null = null
  return {
    set(name, value) {
      const text = String(value)
      if (values.get(name) === text) return
      values.set(name, text)
      wrapper?.setAttribute(`data-${name}`, text)
    },
    attach(element) {
      wrapper = element
      for (const [name, text] of values) element.setAttribute(`data-${name}`, text)
      return () => {
        if (wrapper === element) wrapper = null
      }
    },
  }
}

// The six the store holds, as they read: the screen, the level in hand, what the renderer started on, the tier,
// the look and its variant. A look not loaded is drawn plain, and reads so
function write(readout: Readout, state: GameState): void {
  readout.set('screen', state.screen)
  readout.set('level', state.level ?? '')
  readout.set('backend', state.drawing ?? '')
  readout.set('tier', state.tier)
  readout.set('look', state.look ? state.look.id : 'plain')
  readout.set('variant', state.variant ?? '')
}

// Writes the six now, and again whenever the store changes. It gives the way to stop
export function readStore(store: StoreApi<GameState>, readout: Readout): () => void {
  write(readout, store.getState())
  return store.subscribe((state) => write(readout, state))
}
