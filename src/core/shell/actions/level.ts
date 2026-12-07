import { record, writeProgress } from '../../game/progress.ts'
import type { Journey } from '../../game/journey.ts'
import type { Level } from '../../rules/level.ts'
import { isBuilt } from '../../rules/level.ts'
import type { Settings } from '../settings.ts'
import { writeSettings } from '../settings.ts'
import type { MakeActions } from '../store.ts'

// A level's own screens: its card, its pause and its result. They are written whole with the screens they serve
export interface LevelActions {
  // Opens a level's card, by its id, and loads its look
  open(level: string): void
  // From the card, to play
  start(): void
  pause(): void
  resume(): void
  // The level in hand again, from its start
  retry(): void
  // What the player keeps of what the result offers, by its id, or null for none of it
  keep(chosen: string | null): void
  // Lays some settings over those held, and saves them
  change(settings: Partial<Settings>): void
}

// A level of the game by its id, with the journey that holds it
function find(journeys: readonly Journey[], id: string): { journey: Journey; level: Level } | null {
  for (const journey of journeys) for (const level of journey.levels) if (level.id === id) return { journey, level }
  return null
}

export const level: MakeActions<LevelActions> = (host) => {
  const { store, storage, flags } = host

  const actions: LevelActions = {
    open(id) {
      const found = find(host.game.journeys, id)
      if (!found || !isBuilt(found.level)) {
        console.warn(`There is no level '${id}' to open in ${host.game.title}.`)
        return
      }
      // The card holds no run: the run is made as the card is left, so that its clock starts at the press
      const key = found.level.look ?? host.looks.own
      const held = key === undefined ? null : host.looks.held(key)
      store.setState({ screen: 'card', journey: found.journey.id, level: id, run: null, sequence: null, look: held ? held.default : null, sound: held?.sound ?? null, variant: flags.variant })
      if (key !== undefined && !held) {
        void host.looks.load(key).then((loaded) => {
          const state = store.getState()
          if (loaded && state.level === id && state.run === null) store.setState({ look: loaded.default, sound: loaded.sound ?? null })
        })
      }
    },
    start() {
      const state = store.getState()
      if (state.screen === 'card' && state.level) host.actions.play(state.level)
    },
    pause() {
      if (store.getState().screen === 'playing') store.setState({ screen: 'paused' })
    },
    resume() {
      if (store.getState().screen === 'paused') store.setState({ screen: 'playing' })
    },
    retry() {
      const state = store.getState()
      if ((state.screen === 'result' || state.screen === 'paused') && state.level) host.actions.play(state.level)
    },
    keep(chosen) {
      // The result was laid in as the run ended, with nothing chosen; what is chosen is laid in again over it,
      // which keeps the stars and the best and replaces what the level carries on
      const state = store.getState()
      const run = state.run
      const result = run?.result
      if (state.screen !== 'result' || !run || !result || !state.journey || !state.level) return
      const progress = record(state.progress, state.journey, state.level, result, run.carry(chosen))
      storage.own('progress').write(writeProgress(progress))
      store.setState({ progress })
    },
    change(changed) {
      const state = store.getState()
      const settings: Settings = { ...state.settings, ...changed, version: 1 }
      writeSettings(storage.shared('settings'), settings)
      // A quality pinned in the settings pins the tier, unless the address pins one itself
      const tier = flags.tier ?? (settings.quality !== 'auto' ? settings.quality : state.tier)
      store.setState({ settings, tier })
    },
  }

  // Esc and P pause a run and resume a paused one, and a run pauses as its tab is hidden. The pause screen is on
  // the page only while paused, so these listen for the page's life, from here
  window.addEventListener('keydown', (event) => {
    if (event.repeat || !(event.key === 'Escape' || event.code === 'KeyP')) return
    const screen = store.getState().screen
    if (screen === 'playing') actions.pause()
    else if (screen === 'paused') actions.resume()
    else return
    event.preventDefault()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') actions.pause()
  })

  return {
    actions,
    // Where the address names a level without the pilot, or names none, the page opens on a card: the level's,
    // or the game's first that can be played. With the pilot the run starts at once, past the card, as play's
    // own entry starts it
    enter(given) {
      if (given.pilot) return false
      const id = given.level ?? host.game.journeys.flatMap((journey) => journey.levels).find((one) => isBuilt(one))?.id
      if (id === undefined) return false
      actions.open(id)
      return store.getState().screen === 'card'
    },
  }
}
