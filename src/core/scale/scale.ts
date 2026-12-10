// Not built yet.

// The arithmetic of powers of ten, which names nothing: where a value stands on a ladder, what a span comes to at
// a clock, and how fast a hand turns. Until it is built each gives an answer that moves nothing: no power, no
// time and no turn, and a hand drawn still

// Powers of ten above a ladder's foot
export const placeOn: (value: number, foot: number) => number = () => 0

// What a span of seconds comes to at a clock, in seconds of play
export const spanAtClock: (span: number, clock: number) => number = () => 0

// The time to cross a size at a rate
export const crossing: (size: number, rate: number) => number = () => 0

// How many times a second a hand turns that turns once in period, seen with focus at the centre of the view
export const turnsASecond: (period: number, focus: number) => number = () => 0

// How far such a hand has turned after some seconds, in turns
export const angleAfter: (period: number, focus: number, seconds: number) => number = () => 0

// How a hand or a dial is drawn at its rate: a solid ring past three turns a second, as no flash may repeat faster
export const drawnAs: (turnsASecond: number) => 'ring' | 'turning' | 'still' = () => 'still'
