import { defineLevel } from '../../../../core/index.ts'

// A valley road, out to the valley's head and half-way back. The turn stands at the head and the finish half-way
// back to the start, so the turn falls two thirds of the way along the course, and at ten a second the whole of
// it takes a minute.
//
// The road out as far as the finish is passed once, and teaches the gates: a first choice two seconds in, a wall
// with a gate on each side of it, a loss on the middle line for a mass that is not steered, and a gain beside a
// halving. The road between the finish and the head is passed twice, and every gate on it but the loss on its
// middle line comes as two: one is taken on the way out and the other is still there on the way back, so the
// order they are taken in is the level's own choice. Adding first and doubling on the way back is what reaches
// critical mass:
//
//   as it comes  +4, +6, +8, ×2, ×2, and back +20, +15: 111
//   at its best  +4, +6, +8, +15, +20, and back ×2, ×2: 216
export const level = defineLevel({
  id: 'greenwood',
  name: 'Greenwood',
  play: {
    speed: 10,
    strip: {
      length: 460,
      width: 8,
      walls: [
        { s: [60, 110], x: 0 },
        { s: [280, 330], x: 0 },
      ],
    },
    turn: { at: 400, to: 200 },
    stars: [60, 200],
    gates: [
      { kind: 'add', by: 4, s: 20, x: -2, width: 3.6 },
      { kind: 'add', by: 2, s: 20, x: 2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 85, x: -2, width: 3.6 },
      { kind: 'add', by: 6, s: 85, x: 2, width: 3.6 },
      { kind: 'subtract', by: 3, s: 140, x: 0, width: 2.4 },
      { kind: 'divide', by: 2, s: 180, x: -2.6, width: 2.4 },
      { kind: 'add', by: 8, s: 180, x: 2.6, width: 2.4 },
      { kind: 'multiply', by: 2, s: 240, x: -2, width: 3.6 },
      { kind: 'add', by: 15, s: 240, x: 2, width: 3.6 },
      { kind: 'add', by: 20, s: 305, x: -2, width: 3.6 },
      { kind: 'multiply', by: 2, s: 305, x: 2, width: 3.6 },
      { kind: 'subtract', by: 10, s: 360, x: 0, width: 2.4 },
    ],
  },
})
