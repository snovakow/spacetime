import { defineLevel } from '../../../../core/index.ts'

// A valley road, out to the valley's head and half-way back. The turn stands at the head and the finish half-way
// back to the start, so the turn falls two thirds of the way along the course, and at ten a second the whole of
// it takes a minute. The mass fires by itself, up the valley, whichever way it is heading.
//
// The road out as far as the finish is passed once, and teaches the level's parts one at a time: a first choice
// two seconds in; four sentries, who hold, to be shot down from a distance or paid for; a wall with one of a pair
// of gates on each side of it; six soldiers, who advance; a loss on the middle line for a mass that is not
// steered; and a barricade of twelve that seals a tripling, beside a small gain that is open.
//
// The road between the finish and the head is passed twice. A doubling swings across it; a halving stands
// beside a gain; a second wall has a pair, with forty sentries before its doubling; a rope of 150 seals a
// tripling and holds a squad of 120 behind it; and the last two gates are no pair, so one is taken on the way
// out and the other is still there on the way back. A gate that is still sealed is not.
//
// Past the turn stands a horde of 6,000, held until the turn wakes it. It makes for the mass, a little faster
// than the mass travels, and the mass's shots now fly behind it, into the horde. A mass of a few hundred holds
// it off; one of two hundred is run down before the finish; and a long column loses some of its tail.
//
// Its captain stands before it at the valley's head. Once the mass has turned he throws onto the road where the
// mass is making for, a ring and then the strike, every few seconds while it is within his reach, which no mass
// that fills the road can wholly dodge. Beside the road at the valley's head a giant tree is held by a rope of
// 360: the mass's shots wear it down on the way out, and finish it as the mass runs back, if the mass keeps to
// that side, and the tree falls across the road behind the mass, onto the front of the horde.
//
// So the order the gates are taken in is the level's own choice:
//
//   as they come  (1 + 4 + 10) × 3 × 2, + 35, × 2 × 3 × 2: 1,500 at the turn, the most the mass draws, and + 200
//                 on the way back, less two of the captain's strikes and what the horde takes of so long a
//                 column: 1,630, where without the tree it would be 1,516
//   at its best   the swinging doubling and the last one left for the way back. (1 + 4 + 10) × 3 + 35, × 2: 160;
//                 less the rope's 35, × 3, less its squad's 2, + 200: 573 at the turn, and back × 2 × 2, less what
//                 the strikes take before each doubling: 2,128
//
// Its place, on the game's three axes:
//
//   size   100 m, the order of the giant tree that waits to fall, as tall as the tallest trees there are: the
//          coast redwood Hyperion stands 116.22 m (Wikipedia, Hyperion (tree)), on Space's People rung
//   date   a thousand years ago: the game's own, the battle being one it tells and no history's, set among the
//          armies of Evolution's Wall
//   clock  a second to the second: the game's own, the battle played at the pace it is fought, a body's own clock,
//          which the mass's ten units a second bears out, near a sprinter's best of 12.4 m/s (Wikipedia, Footspeed:
//          a record of 44.72 km/h)
export const level = defineLevel({
  id: 'greenwood',
  name: 'Greenwood',
  line: 'Your fire clears the road. Grow, turn back, and outrun what wakes.',
  place: { size: 100, date: -1000, clock: 1 },
  look: 'greenwood',
  play: {
    speed: 10,
    strip: {
      length: 580,
      width: 8,
      walls: [
        { s: [60, 110], x: 0 },
        { s: [280, 330], x: 0 },
      ],
    },
    turn: { at: 400, to: 200, frees: { bodies: [5] } },
    stars: [600, 2000],
    verb: { kind: 'fire', arc: { range: 30 } },
    cast: {
      sentry: { kind: 'hold', strength: 1 },
      soldier: { kind: 'advance', strength: 1, speed: 3 },
      horde: { kind: 'seek', strength: 1, speed: 14 },
    },
    bodies: [
      { cast: 'sentry', s: 45, x: 2, width: 1.3, count: 4, counted: true },
      { cast: 'soldier', s: 125, x: -2, width: 1.7, count: 6, counted: true },
      { cast: 'soldier', s: 262, x: 0, width: 3, count: 24, counted: true },
      { cast: 'sentry', s: 296, x: 2, width: 3.2, count: 40, counted: true },
      { cast: 'soldier', s: 372, x: 0, width: 5, count: 120, counted: true, held: true },
      { cast: 'horde', s: 506.5, x: 0, width: 7.6, count: 6000, held: true },
    ],
    blockers: [
      { count: 12, s: 170, x: -2.6, width: 2.4, frees: { gates: [5] } },
      { count: 150, s: 350, x: 0, width: 3, skin: 'rope', frees: { gates: [12], bodies: [4] } },
      // The tree's rope, at the road's edge past the turn, where no mass comes to it
      { count: 360, s: 410, x: -3.4, width: 1.2, skin: 'rope', frees: { setPieces: [0] } },
    ],
    setPieces: [{ kind: 'fall', id: 'tree', onto: { s: [382, 422] } }],
    bosses: [{ s: 436, x: 0, health: 400, toll: 20, attacks: [{ kind: 'impact', radius: 1.4, warn: 1.5, open: { from: 40, to: 75 } }] }],
    gates: [
      { kind: 'add', by: 4, s: 20, x: -2, width: 3.6 },
      { kind: 'add', by: 2, s: 20, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 85, x: -2, width: 3.6, ways: { pair: 0 } },
      { kind: 'add', by: 10, s: 85, x: 2, width: 3.6, ways: { pair: 0 } },
      { kind: 'subtract', by: 3, s: 140, x: 0, width: 2.4 },
      { kind: 'multiply', by: 3, s: 180, x: -2.6, width: 2.4 },
      { kind: 'add', by: 8, s: 180, x: 2.6, width: 2.4 },
      { kind: 'multiply', by: 2, s: 225, x: 0, width: 2.4, ways: { moves: { span: 4.4, period: 4 } } },
      { kind: 'divide', by: 2, s: 250, x: -2, width: 3.6 },
      { kind: 'add', by: 35, s: 250, x: 2, width: 3.6 },
      { kind: 'add', by: 50, s: 305, x: -2, width: 3.6, ways: { pair: 1 } },
      { kind: 'multiply', by: 2, s: 305, x: 2, width: 3.6, ways: { pair: 1 } },
      { kind: 'multiply', by: 3, s: 362, x: 0, width: 3 },
      { kind: 'multiply', by: 2, s: 385, x: 2, width: 3.6 },
      { kind: 'add', by: 200, s: 385, x: -2, width: 3.6 },
    ],
    // The captain throws while the mass is within a hundred of him, resting two and a half seconds between
    tuning: { capacity: { bodies: 6400 }, phases: { boss: { range: 100, rest: 2.5 } } },
  },
})
