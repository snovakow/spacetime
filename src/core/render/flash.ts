// The flash rule is the one limiter that every flash of every look passes through: no more than three a second,
// a flash of the whole picture dimmed, and none where motion is stilled. It is pure and imports no package, so
// its arithmetic is tested. It counts in the game's ticks, sixty to a second, so a run held at a tick shows one
// flash however its frames fell

// What a look asks for at a cue: how long the flash lasts, how strong it is from 0 to 1, and whether it
// brightens the whole picture
export interface FlashAsk {
  readonly seconds: number
  readonly strength: number
  readonly full?: boolean
}

export interface FlashRule {
  // A flash asked for at a tick. It is let through, dimmed or dropped, and nothing is said of which
  ask(flash: FlashAsk, tick: number): void
  // What is allowed at an instant, 0 to 1: the only brightening of the whole picture a look draws by
  at(tick: number, alpha: number): number
  // The most flashes let through in any one second since it was made
  readonly most: number
}

// The rule's numbers. A second is sixty ticks, and a flash is let through only once a third of one has passed
// since the last, so that no second, wherever it is begun, holds more than three. A flash of the whole picture
// is let through at half the strength asked for
export const flashNumbers = Object.freeze({ ticksASecond: 60, aSecond: 3, dim: 0.5 })

// The ticks that must lie between the start of one flash and the start of the next
const gap = flashNumbers.ticksASecond / flashNumbers.aSecond

// Where each number of the rule stands in its array. They are kept in one, and not in variables of the rule's
// functions, since they are read in every frame and a number with a fraction kept in such a variable is made
// anew at every write: the tick the flash in hand began at, how many ticks it lasts and how strong it is, then
// the ticks the last three let through began at
const at = { began: 0, lasts: 1, strength: 2, starts: 3 } as const

// A rule with nothing asked of it yet. still is whether motion is stilled, under which nothing passes
export const createFlashRule: (still: boolean) => FlashRule = (still) => {
  const kept = new Float64Array(at.starts + flashNumbers.aSecond)
  kept[at.began] = -Infinity
  kept.fill(-Infinity, at.starts)
  let passed = 0
  let most = 0

  // What the flash in hand allows at an instant: its whole strength as it begins, falling evenly to nothing
  // over its length
  const level = (ticks: number): number => {
    const since = ticks - kept[at.began]
    if (!(since >= 0) || since >= kept[at.lasts]) return 0
    return kept[at.strength] * (1 - since / kept[at.lasts])
  }

  return {
    ask(flash, tick) {
      if (still) return
      const lasts = flash.seconds * flashNumbers.ticksASecond
      const asked = Math.min(1, flash.strength) * (flash.full ? flashNumbers.dim : 1)
      if (!(lasts > 0) || !(asked > 0) || !Number.isFinite(tick)) return
      // Dropped: one that comes sooner after the last than the rule lets a flash repeat, and one that would
      // not show over what the flash in hand still allows, which is let fade as it was
      if (tick - kept[at.began] < gap) return
      if (asked <= level(tick)) return
      kept[at.began] = tick
      kept[at.lasts] = lasts
      kept[at.strength] = asked
      // Counted against the second that ends with it: itself, and those of the last few that began inside it
      let inSecond = 1
      for (let place = 0; place < flashNumbers.aSecond; place++) if (tick - kept[at.starts + place] < flashNumbers.ticksASecond) inSecond++
      kept[at.starts + (passed % flashNumbers.aSecond)] = tick
      passed++
      if (inSecond > most) most = inSecond
    },
    at(tick, alpha) {
      return still ? 0 : level(tick + alpha)
    },
    get most() {
      return most
    },
  }
}
