import { defineJourney } from '../../../core/index.ts'
import { level as eon } from './eon/level.ts'
import { level as laser } from './laser/level.ts'
import { level as lightning } from './lightning/level.ts'
import { level as seasons } from './seasons/level.ts'

// Time: the same journey as Space's, through clocks, with the pace under the thumb. Its levels from the fastest
// clock to the slowest.
//
// Its ladder runs from 10⁻²⁷ s to 10¹⁸ s, measured from a second, the body's own clock. A level stands on it at the
// time it spans, sixty of its seconds. Every power of ten turns a hand once in that length of time, and so does
// each mark. Every mark's place is an order of magnitude read from the reference it names, or computed from one;
// a mark with none is not drawn

// A year of 365.25 days, in seconds
const year = 31_557_600

// The speed of light in a vacuum, exact by the metre's own definition (Wikipedia, Speed of light)
const light = 299_792_458

// The rungs are named stretches of clocks, each from a unit of time to a thousand of it, or to the next unit that
// has a name of its own: Light from attoseconds to picoseconds, Spark from nanoseconds to microseconds, and so on
export const journey = defineJourney({
  id: 'time',
  name: 'Time',
  line: 'How fast',
  rules: ['pace'],
  levels: [laser, lightning, seasons, eon],
  along: 'clock',
  span: { from: 1e-27, to: 1e18, home: 1 },
  levelSpan: 60,
  hands: true,
  rungs: [
    { id: 'instant', name: 'Instant', from: 1e-27, to: 1e-18 },
    { id: 'light', name: 'Light', from: 1e-18, to: 1e-9 },
    { id: 'spark', name: 'Spark', from: 1e-9, to: 1e-3 },
    { id: 'blink', name: 'Blink', from: 1e-3, to: 1 },
    { id: 'beat', name: 'Beat', from: 1, to: 60 },
    { id: 'day', name: 'Day', from: 3600, to: 7 * 86400 },
    { id: 'year', name: 'Year', from: 7 * 86400, to: 10 * year },
    { id: 'life', name: 'Life', from: 10 * year, to: 1e3 * year },
    { id: 'age', name: 'Age', from: 1e3 * year, to: 1e6 * year },
    { id: 'epoch', name: 'Epoch', from: 1e6 * year, to: 1e9 * year },
    { id: 'deep-time', name: 'Deep Time', from: 1e9 * year, to: 1e18 },
  ],
  marks: [
    // What a body feels of motion too fast to follow, each at the length of time its motion runs at
    {
      id: 'solidity',
      name: 'Solidity',
      at: 2 * Math.PI * 2.4188843265864e-17,
      source: "Wikipedia, Atomic units: hydrogen's electron goes once round its orbit in 2π atomic units of time, the unit being 2.4188843265864 × 10⁻¹⁷ s",
    },
    {
      id: 'colour',
      name: 'Colour',
      at: 555e-9 / light,
      source: "Wikipedia, Luminous efficiency function: the eye's peak at 555 nm; one swing of light of that wavelength, by the speed of light",
    },
    {
      id: 'warmth',
      name: 'Warmth',
      at: 1e-13,
      source: "Wikipedia, Molecular vibration: molecules vibrate from below 10¹³ Hz to about 10¹⁴ Hz; one swing at 10¹³ Hz",
    },
    {
      id: 'tone',
      name: 'Tone',
      at: 1 / 440,
      source: 'Wikipedia, A440 (pitch standard): the A above middle C, 440 Hz, inside the 20 to 20,000 Hz of human hearing (Wikipedia, Hearing range)',
    },
    // The body's own, at home and above it
    {
      id: 'heartbeat',
      name: 'Heartbeat',
      at: 1,
      source: 'Wikipedia, Heart rate: a resting adult heart beats 60 to 100 times a minute; at 60, once a second',
    },
    {
      id: 'lifetime',
      name: 'Lifetime',
      at: 2.5e9,
      source: 'Wikipedia, Orders of magnitude (time): 2.5 Gs, the typical human life expectancy in the developed world',
    },
    {
      id: 'galaxy',
      name: 'Turn of the galaxy',
      at: 225e6 * year,
      source: 'Wikipedia, Galactic year: one galactic year is approximately 225 million Earth years',
    },
    {
      id: 'universe',
      name: 'Age of the universe',
      at: 13.8e9 * year,
      source: 'Wikipedia, Age of the universe: 13.8 billion years, from the Planck data',
    },
  ],
  // The body's own stretch, from the shortest moment its senses tell apart to the length of its life. Below it the
  // body feels motion only as its average; above it, it sees only stills
  stretches: [
    {
      name: 'The body',
      from: 1 / 60,
      to: 2.5e9,
      fromSource: "Wikipedia, Flicker fusion threshold: usually taken between 48 and 60 Hz; the eye's quickest, a sixtieth of a second",
      toSource: 'Wikipedia, Orders of magnitude (time): 2.5 Gs, the typical human life expectancy in the developed world',
    },
  ],
  // Between two of its levels the ladder changes gear, its focus climbing from one clock to the next
  passage: { along: 'clock', steps: [{ beats: [{ kind: 'regear' }] }] },
  // In play and on a card: a heartbeat, a lifetime and a turn of the galaxy at the level's clock
  dials: { clock: 'clock', marks: ['heartbeat', 'lifetime', 'galaxy'] },
})
