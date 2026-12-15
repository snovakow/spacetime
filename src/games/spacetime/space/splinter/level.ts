import { defineLevel } from '../../../../core/index.ts'

// Inside a capillary, on the way to a wound. The mass is white cells, and it does nothing at range: it eats what
// it touches, where the antibodies have marked that as safe to eat, and loses one for one to everything else. A
// pulse surges the flow once a second and carries the mass with it, half as fast again at its height, so the
// 640 of the vessel take 57.5 seconds where ten a second alone would take 64.
//
// The bacteria stand in colonies that double every four seconds, each with its number over it, up to the most
// its kind grows to: a germ's colony to 24, a bloom to 96, and the nest at the wound to 320. So what stands far
// down the vessel has doubled many times before the mass comes to it, a feast where it is marked and a wall of
// teeth where it is not, and the marks are the level's own to give: some colonies are marked from the start,
// some never, and some as the mass comes up to them, in view, a few seconds before it must choose.
//
// The first third teaches the parts one at a time: a first choice of two gains, two seconds in; a colony to eat
// on one side and one to keep clear of on the other; a pair of gates, with one germ on the middle line behind
// them for a mass that is not steered; a colony that is marked as the mass nears it, opposite one that never is;
// and a colony to eat before a small gain, against a doubling.
//
// In the second third the vessel forks, a wall down its middle, and a mass as wide as a branch takes all that
// is in it. The first fork has a bloom of 96 on the left with a sting of 24 behind it, and a doubling on the
// right, so the left is the better branch for a mass under 72 and the right for one over. Between the forks a
// bloom stands in the open, a threat that half fills the vessel until it is marked at 26 seconds, three and a
// half before the mass reaches it. The second fork has a bloom on the left that is marked at 30 seconds, two
// before the fork, and on the right a sure 40 with a sting behind it.
//
// The change in the last third: until then the bacteria stand where they are and double; from the clot on they
// come loose and swim up the vessel at the mass. The clot lies right across the vessel at 440, and the mass
// pays ten to break through it, which wakes four shoals that were held behind it. A doubling swings across the
// vessel just past the clot. Then two more forks, with a shoal coming down each branch: at the first the left
// shoal has been marked all along, and at the second the right one is marked at 47 seconds, two before the fork.
// The wound is at the end: the nest, wall to wall, marked at 51 seconds, as the mass comes into its last
// stretch, and eaten whole it is 320 and what it grows back while it is eaten.
//
//   the pilot      + 4, + 7, × 2, + 24, the colony and the doubling at 190 both, by a swerve: 146; × 2, + 126,
//                  + 96, less the clot's 10, × 2: 1,008; + 60, + 80, and the nest: 1,468
//   as they come   keeping left, and so never the doublings: 620
//   not steered    lost to the germ on the middle line, ten seconds in
//
// So critical mass, 1,200, takes every doubling, the swinging one among them, and no more than one wrong branch.
//
// Its place, on the game's three axes:
//
//   size   10 µm, the order of the vessel and of the cells in it: a capillary is 5 to 10 micrometres across
//          (Wikipedia, Capillary), and a neutrophil, the white cell that is first to a wound, 12 to 15 in a blood
//          smear (Wikipedia, Neutrophil), on Space's Cell rung
//   date   500 million years ago, when antibodies first mark anything: the acquired immune system "originated
//          in jawed fish approximately 500 million years ago" (Wikipedia, Adaptive immune system)
//   clock  a second to the second: the level's pulse beats once a second, 60 a minute, a resting heart's own
//          pace, which is 60 to 100 a minute (Wikipedia, Heart rate); and at ten cells' widths a second the mass
//          rides at a tenth of a millimetre a second, the order of the 0.03 cm/s that blood makes in a capillary
//          (Wikipedia, Hemodynamics)
export const level = defineLevel({
  id: 'splinter',
  name: 'Splinter',
  line: 'Eat what the antibodies have marked. Everything else eats you.',
  place: { size: 1e-5, date: -500_000_000, clock: 1 },
  sources: {
    size: 'A capillary is 5 to 10 micrometres across (Wikipedia, Capillary)',
    date: 'The acquired immune system originated in jawed fish about 500 million years ago (Wikipedia, Adaptive immune system)',
    clock: 'A pulse a second, a resting heart at 60 beats a minute (Wikipedia, Heart rate)',
  },
  look: 'splinter',
  play: {
    speed: 10,
    strip: {
      length: 640,
      width: 8,
      walls: [
        { s: [235, 300], x: 0 },
        { s: [360, 430], x: 0 },
        { s: [460, 530], x: 0 },
        { s: [545, 600], x: 0 },
      ],
    },
    stars: [500, 1200],
    verb: { kind: 'engulf' },
    prey: {
      kind: 'marked',
      marks: [
        { group: 0 },
        { group: 3, open: { from: 8, to: 90 } },
        { group: 5 },
        { group: 6 },
        { group: 8, open: { from: 26, to: 90 } },
        { group: 9, open: { from: 30, to: 90 } },
        { group: 11 },
        { group: 14, open: { from: 47, to: 90 } },
        { group: 15, open: { from: 51, to: 90 } },
      ],
    },
    cast: {
      germ: { kind: 'multiply', strength: 1, every: 4, most: 24 },
      bloom: { kind: 'multiply', strength: 1, every: 4, most: 96 },
      swimmer: { kind: 'advance', strength: 1, speed: 3 },
      nest: { kind: 'multiply', strength: 1, every: 4, most: 320 },
    },
    bodies: [
      // 0, 1: the first prey and the first threat, one each side
      { cast: 'germ', s: 50, x: -2.2, width: 1, count: 4, counted: true },
      { cast: 'germ', s: 50, x: 2.2, width: 1, count: 3, counted: true },
      // 2: one on the middle line, for a mass that is not steered
      { cast: 'germ', s: 115, x: 0, width: 0.1, count: 1, counted: true },
      // 3, 4: a colony the antibodies reach in view, beside one they never do
      { cast: 'germ', s: 140, x: 2.4, width: 1, count: 6, counted: true },
      { cast: 'germ', s: 140, x: -2.4, width: 1, count: 6, counted: true },
      // 5: a colony to eat before a small gain, against a doubling
      { cast: 'germ', s: 190, x: -2.6, width: 1, count: 6, counted: true },
      // 6, 7: the first fork's left branch, a bloom to eat and its sting behind it
      { cast: 'bloom', s: 265, x: -2, width: 2, count: 5, counted: true },
      { cast: 'germ', s: 292, x: -2.5, width: 1, count: 6, counted: true },
      // 8: a bloom in the open, marked as the mass comes up to it
      { cast: 'bloom', s: 330, x: 2, width: 2, count: 3, counted: true },
      // 9, 10: the second fork, a bloom marked before the fork on the left and a sting on the right
      { cast: 'bloom', s: 398, x: -2, width: 2, count: 4, counted: true },
      { cast: 'germ', s: 420, x: 2.5, width: 1, count: 6, counted: true },
      // 11 to 14: the swimmers, held behind the clot, two to each of the last two forks
      { cast: 'swimmer', s: 520, x: -2, width: 3, count: 60, counted: true, held: true },
      { cast: 'swimmer', s: 520, x: 2, width: 3, count: 60, counted: true, held: true },
      { cast: 'swimmer', s: 600, x: -2, width: 3, count: 80, counted: true, held: true },
      { cast: 'swimmer', s: 600, x: 2, width: 3, count: 80, counted: true, held: true },
      // 15: the wound
      { cast: 'nest', s: 632, x: 0, width: 4, count: 10, counted: true },
    ],
    // The clot, right across the vessel: the mass pays its way through, and what it held comes loose
    blockers: [{ count: 10, s: 440, x: 0, width: 8, frees: { bodies: [11, 12, 13, 14] } }],
    // The pulse, once a second from the first to the last
    hazards: [{ kind: 'pulse', surge: 1.5, lasts: 0.45, every: 1 }],
    gates: [
      { kind: 'add', by: 4, s: 20, x: -2, width: 3.6 },
      { kind: 'add', by: 2, s: 20, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 95, x: -2, width: 3.6, ways: { pair: 0 } },
      { kind: 'add', by: 10, s: 95, x: 2, width: 3.6, ways: { pair: 0 } },
      { kind: 'add', by: 20, s: 196, x: -2.6, width: 2.4 },
      { kind: 'multiply', by: 2, s: 190, x: 2.6, width: 2.4 },
      { kind: 'multiply', by: 2, s: 268, x: 2, width: 3.6 },
      { kind: 'add', by: 30, s: 330, x: -2.6, width: 2.4 },
      { kind: 'add', by: 40, s: 395, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 448, x: 0, width: 2.4, ways: { moves: { span: 4.4, period: 4 } } },
    ],
    tuning: { capacity: { bodies: 1200 } },
  },
})
