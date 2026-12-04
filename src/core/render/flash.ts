// Not built yet.

// The flash rule is the one limiter that every flash of every look passes through: no more than three a second,
// a flash of the whole picture dimmed, and none where motion is stilled. It is pure and imports no package, so
// its arithmetic is tested. Until it is built it lets nothing through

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

// A rule with nothing asked of it yet. still is whether motion is stilled, under which nothing passes
export const createFlashRule: (still: boolean) => FlashRule = () => ({ ask() {}, at: () => 0, most: 0 })
