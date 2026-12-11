import type { Journey } from '../../game/journey.ts'
import type { Manifest } from '../../game/manifest.ts'
import { startOf } from '../../game/manifest.ts'
import { record, writeProgress } from '../../game/progress.ts'
import type { Level } from '../../rules/level.ts'
import { isBuilt } from '../../rules/level.ts'
import { createRun } from '../../rules/run.ts'
import type { Result } from '../../rules/run.ts'
import type { MakeActions } from '../store.ts'

// Play: a run begun, and a run ended
export interface PlayActions {
  // Makes a run of one of the game's levels, by its id, as the game's manifest starts it, and goes to play
  play(level: string): void
  // Takes a run's result, once: what it won is kept and saved, and the page goes to the result
  finish(result: Result): void
}

// A level of the game by its id, with the journey that holds it
function find(game: Manifest, id: string): { journey: Journey; level: Level } | null {
  for (const journey of game.journeys) for (const level of journey.levels) if (level.id === id) return { journey, level }
  return null
}

// The first level of the game there is anything to play in
function firstBuilt(game: Manifest): string | null {
  for (const journey of game.journeys) for (const level of journey.levels) if (isBuilt(level)) return level.id
  return null
}

// A seed of thirty-two bits, for a run the address names none for
const freshSeed = (): number => Math.floor(Math.random() * 2 ** 32)

export const play: MakeActions<PlayActions> = (host) => {
  const actions: PlayActions = {
    play(id) {
      const found = find(host.game, id)
      if (!found || !isBuilt(found.level)) {
        console.warn(`There is no level '${id}' to play in ${host.game.title}.`)
        return
      }
      const { store, flags } = host
      const state = store.getState()
      // The address's flags reach the run here: who steers, its seed, its count and sight at the start, and the
      // most bodies it holds
      const run = createRun(found.level, {
        ...startOf(host.game, found.level, state.progress),
        seed: flags.seed ?? freshSeed(),
        pilot: flags.pilot,
        bodyCap: flags.horde ?? undefined,
        mass: flags.mass ?? undefined,
        sight: flags.sight ?? undefined,
      })
      host.steer.reset()

      // The level's look where it is loaded already, and otherwise plain until it is
      const key = found.level.look ?? host.looks.own
      const held = key === undefined ? null : host.looks.held(key)
      store.setState({ screen: 'playing', journey: found.journey.id, level: id, run, sequence: null, look: held ? held.default : null, sound: held?.sound ?? null, variant: flags.variant, ready: null })
      if (key !== undefined && !held) {
        void host.looks.load(key).then((loaded) => {
          if (loaded && store.getState().run === run) store.setState({ look: loaded.default, sound: loaded.sound ?? null })
        })
      }
    },
    finish(result) {
      const { store, storage } = host
      const state = store.getState()
      const run = state.run
      if (!run || run.result !== result || state.screen === 'result' || !state.journey || !state.level) return
      const progress = record(state.progress, state.journey, state.level, result, run.carry(null))
      storage.own('progress').write(writeProgress(progress))
      store.setState({ screen: 'result', progress })
    },
  }
  return {
    actions,
    // Where the address asks for the pilot, the level it names is played at once, or the game's first. Without
    // the pilot nothing is played as the page starts: a level's card or the title is shown first
    enter(flags) {
      if (!flags.pilot) return false
      const id = flags.level ?? firstBuilt(host.game)
      if (id === null) return false
      actions.play(id)
      return host.store.getState().screen === 'playing'
    },
  }
}
