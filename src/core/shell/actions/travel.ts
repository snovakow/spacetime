import type { Journey } from '../../game/journey.ts'
import { writeProgress } from '../../game/progress.ts'
import { passageBetween, play } from '../../game/sequence.ts'
import type { SequencePlay } from '../../game/sequence.ts'
import { follows } from '../../game/unlock.ts'
import type { BuiltLevel, Level } from '../../rules/level.ts'
import { isBuilt } from '../../rules/level.ts'
import type { MakeActions } from '../store.ts'

// Travel between levels: the title, a map, the passage into a level and a journey's ending
export interface TravelActions {
  toTitle(): void
  // The map of one of the game's ideas, by its id
  toMap(idea: string): void
  // The id of the level that follows the one in hand, or null where none does
  following(): string | null
  // On to what follows: the passage into the next level, or the journey's ending
  next(): void
  // Past the sequence that is playing, where it may be skipped
  skip(): void
  // The sequence that was playing has played out
  ended(): void
  // Plays a journey's ending, by the journey's id
  ending(journey: string): void
}

// The player of one of a journey's sequences: its passage between two of its levels, or, with no two levels, its
// ending. mass is the count the sequence starts with. It gives null where the journey has no such sequence, and
// whatever one would lead to then follows at once
const playerOf: (journey: Journey, between: { readonly from: Level; readonly to: Level } | null, mass: number) => SequencePlay | null = (journey, between, mass) => {
  const steps = between ? passageBetween(journey, between.from, between.to) : (journey.ending?.steps ?? null)
  return steps ? play(steps, { mass }) : null
}

// Who started the sequence in hand: Next on a result, the page's address, or the map
type Starter = 'next' | 'address' | 'map'

export const travel: MakeActions<TravelActions> = (host) => {
  const { store, flags, storage } = host

  // A level of the game by its id, with the journey that holds it
  const find = (id: string): { journey: Journey; level: Level } | null => {
    for (const journey of host.game.journeys) for (const level of journey.levels) if (level.id === id) return { journey, level }
    return null
  }

  // The count a sequence starts with where no run hands it one: the best a level has been finished on, or its
  // critical mass where it never has been
  const massOf = (level: BuiltLevel): number => {
    const { levels } = store.getState().progress
    return Object.hasOwn(levels, level.id) ? levels[level.id].best : (level.play.stars.at(-1) ?? 1)
  }

  // The sequence that waits for its look to be built and drawn, whether that look is still being fetched, who
  // started the one in hand, and whether it was skipped. They are kept here and not in the store, whose shape
  // says only what the page shows
  let waiting: SequencePlay | null = null
  let fetching = false
  let starter: Starter = 'map'
  let skipped = false

  // A sequence starts once the stage has built and drawn the look in hand: until then it is given no time
  const begin = (): void => {
    const state = store.getState()
    if (!waiting || fetching || (state.screen !== 'passage' && state.screen !== 'ending')) return
    if (state.ready !== (state.look ? state.look.id : 'plain')) return
    const sequence = waiting
    waiting = null
    store.setState({ sequence })
  }
  store.subscribe((state, previous) => {
    if (waiting && (state.ready !== previous.ready || state.look !== previous.look)) begin()
  })

  // Shows a sequence's screen, in the look it is drawn in: the one kept under the key where it is loaded already,
  // and otherwise plain until it has come
  const show = (screen: 'passage' | 'ending', journey: string, level: string | null, key: string | undefined, player: SequencePlay, by: Starter): void => {
    const held = key === undefined ? null : host.looks.held(key)
    waiting = player
    fetching = key !== undefined && !held
    starter = by
    skipped = false
    store.setState({ screen, journey, level, run: null, sequence: null, look: held ? held.default : null, sound: held?.sound ?? null, variant: flags.variant })
    if (key !== undefined && !held) {
      void host.looks.load(key).then((loaded) => {
        if (waiting !== player) return
        fetching = false
        if (loaded) store.setState({ look: loaded.default, sound: loaded.sound ?? null })
        begin()
      })
    } else begin()
  }

  // The passage of a journey from one of its levels into another. Whether one was started
  const passage = (journey: Journey, from: Level, to: Level, mass: number, by: Starter): boolean => {
    const player = playerOf(journey, { from, to }, mass)
    if (!player) return false
    // It is drawn in the look of the level it leads to
    show('passage', journey.id, to.id, to.look ?? host.looks.own, player, by)
    return true
  }

  // A journey's ending, in the look it names. Whether one was started
  const ending = (journey: Journey, mass: number, by: Starter): boolean => {
    const player = journey.ending ? playerOf(journey, null, mass) : null
    if (!journey.ending || !player) return false
    show('ending', journey.id, null, journey.ending.look ?? host.looks.own, player, by)
    return true
  }

  // The level a journey's ending follows: the one it names, or the last of its levels there is anything to play in
  const before = (journey: Journey): BuiltLevel | null => {
    const built = journey.levels.filter((level) => isBuilt(level))
    const named = journey.ending && journey.ending.opensAfter !== 'last-built' ? built.find((level) => level.id === journey.ending?.opensAfter) : undefined
    return named ?? built.at(-1) ?? null
  }

  const actions: TravelActions = {
    toTitle() {
      waiting = null
      store.setState({ screen: 'title', idea: null, journey: null, level: null, run: null, sequence: null, look: null, sound: null })
    },
    toMap(id) {
      const idea = host.game.ideas?.find((one) => one.id === id)
      if (!idea?.map) {
        console.warn(`There is no map '${id}' to show in ${host.game.title}.`)
        return
      }
      waiting = null
      // A map holds no run and is drawn in no level's look
      store.setState({ screen: 'map', idea: id, journey: null, level: null, run: null, sequence: null, look: null, sound: null })
    },
    following() {
      const { level } = store.getState()
      const on = level === null ? null : follows(host.game, level)
      return on && 'level' in on ? on.level : null
    },
    next() {
      const state = store.getState()
      const result = state.run?.result
      if (state.screen !== 'result' || !result?.finished || state.level === null) return
      const on = follows(host.game, state.level)
      if (!on) return
      if ('ending' in on) {
        const journey = host.game.journeys.find((one) => one.id === on.ending)
        if (journey) ending(journey, result.count, 'next')
        return
      }
      const from = find(state.level)
      const to = find(on.level)
      if (!from || !to) return
      // Where the journey has no passage between the two, the next level's card opens at once
      if (!passage(to.journey, from.level, to.level, result.count, 'next')) host.actions.open(on.level)
    },
    skip() {
      const state = store.getState()
      const sequence = state.sequence
      if (!sequence || sequence.done) return
      if (state.screen === 'ending') {
        // An ending may be skipped always, or only once it has been shown in full
        const journey = host.game.journeys.find((one) => one.id === state.journey)
        if (journey?.ending?.skip !== 'always' && !(state.journey !== null && state.progress.endings.includes(state.journey))) return
      } else if (state.screen !== 'passage') return
      skipped = true
      sequence.skip()
      actions.ended()
    },
    ended() {
      const state = store.getState()
      waiting = null
      if (state.screen === 'passage') {
        // A passage ends where it leads: on the card of its level, or, played from the page's address, on the map
        // that shows its journey
        const idea = starter === 'address' ? host.game.ideas?.find((one) => one.map && one.journeys.some((id) => id === state.journey)) : undefined
        if (idea) actions.toMap(idea.id)
        else if (state.level !== null) host.actions.open(state.level)
        else actions.toTitle()
      } else if (state.screen === 'ending') {
        // An ending played out is kept as shown in full, which lets it be skipped from then on, and ends on the
        // title
        const journey = state.journey
        if (!skipped && journey !== null && !state.progress.endings.includes(journey)) {
          const progress = { ...state.progress, endings: [...state.progress.endings, journey] }
          storage.own('progress').write(writeProgress(progress))
          store.setState({ progress })
        }
        actions.toTitle()
      }
    },
    ending(id) {
      const journey = host.game.journeys.find((one) => one.id === id)
      const level = journey ? before(journey) : null
      if (!journey?.ending || !level) {
        console.warn(`There is no ending '${id}' to play in ${host.game.title}.`)
        return
      }
      ending(journey, massOf(level), 'map')
    },
  }

  return {
    actions,
    // Where the address names an ending or a passage, that is the page's first screen: the ending of the journey
    // it names, or of the first journey that has one, and the passage into the level it names from the level
    // before it in its journey that can be played
    enter(given) {
      if (given.ending !== null) {
        const journey = host.game.journeys.find((one) => (given.ending === '' ? one.ending !== undefined : one.id === given.ending))
        const level = journey ? before(journey) : null
        if (journey && level && ending(journey, massOf(level), 'address')) return true
      }
      if (given.passage !== null) {
        const to = find(given.passage)
        const place = to ? to.journey.levels.indexOf(to.level) : -1
        const from = to ? to.journey.levels.slice(0, Math.max(place, 0)).findLast((level) => isBuilt(level)) : undefined
        if (to && from && isBuilt(from) && passage(to.journey, from, to.level, massOf(from), 'address')) return true
      }
      return false
    },
  }
}
