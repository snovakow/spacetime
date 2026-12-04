// The rules step by time, in ticks of one fixed length, and never by frame: a frame hands over the seconds it
// took, and the clock gives the whole ticks they hold. So the same played time is the same number of ticks at any
// frame rate, and one seed gives one result on every device

// One tick, in seconds
export const tickLength = 1 / 60

// A sum of frames can fall a hair short of a whole tick that it is owed: this much of a tick is forgiven
const slack = 1e-9

export interface Clock {
  // How far the time in hand is past the last tick, 0 up to 1, for the drawing to mix the last two ticks by
  readonly alpha: number
  // Takes the seconds a frame took, and gives the whole ticks to step now: most at the most. What is left short
  // of a tick is kept for the next frame, and what is owed past the most is dropped, so a stall never becomes a
  // longer one
  take(seconds: number, most: number): number
}

export function createClock(): Clock {
  // The seconds in hand. They are kept in an array of one, and not in a variable of this function, since a
  // number with a fraction that is written to such a variable is made anew on the heap at every write, and a
  // clock is written in every frame
  const owed = new Float64Array(1)
  return {
    get alpha() {
      return owed[0] / tickLength
    },
    take(seconds, most) {
      if (seconds > 0) owed[0] += seconds
      const ticks = Math.floor(owed[0] / tickLength + slack)
      if (ticks > most) {
        owed[0] = 0
        return most
      }
      owed[0] = Math.max(0, owed[0] - ticks * tickLength)
      return ticks
    },
  }
}
