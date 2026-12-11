// The arithmetic of powers of ten, which names nothing: where a value stands on a ladder, what a span comes to at
// a clock, and how fast a hand turns. A clock is how much time passes in one second of play, in seconds: a
// thousandth where a second of play is a millisecond, and 604,800 where it is a week

// Powers of ten above a ladder's foot. The two are taken apart before they are set against each other, so that a
// ladder as long as a number is wide loses nothing to their ratio
export function placeOn(value: number, foot: number): number {
  return Math.log10(value) - Math.log10(foot)
}

// What a span of seconds comes to at a clock, in seconds of play
export function spanAtClock(span: number, clock: number): number {
  return span / clock
}

// The time to cross a size at a rate
export function crossing(size: number, rate: number): number {
  return size / rate
}

// How many times a second a hand turns that turns once in period, seen with focus at the centre of the view. The
// focus is a clock: the hand whose period it is turns once a second
export function turnsASecond(period: number, focus: number): number {
  return focus / period
}

// How far such a hand has turned after some seconds, in turns
export function angleAfter(period: number, focus: number, seconds: number): number {
  return (seconds * focus) / period
}

// The most turns a second a hand is drawn turning at
const fastest = 3
// The least: under it a minute moves a hand by less than a thousandth of a turn, which no eye follows
const slowest = 1 / 60000

// How a hand or a dial is drawn at its rate: a solid ring past three turns a second, as no flash may repeat faster
export function drawnAs(turns: number): 'ring' | 'turning' | 'still' {
  const rate = Math.abs(turns)
  return rate > fastest ? 'ring' : rate < slowest ? 'still' : 'turning'
}
