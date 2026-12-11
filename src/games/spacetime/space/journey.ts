import { defineJourney } from '../../../core/index.ts'
import { level as greenwood } from './greenwood/level.ts'
import { level as shells } from './shells/level.ts'
import { level as splinter } from './splinter/level.ts'
import { level as theBelt } from './the-belt/level.ts'

// Space: a journey out through scale, each level's final mass fused into the first unit of the next.
//
// Its ladder runs from 10⁻¹⁸ m to 10²⁶ m, forty-four powers of ten measured from a metre, a body's own size. The
// rungs are named stretches of sizes. One named at a single size stands half a power of ten either side of it, so
// that its name stands at that size

// A rung named at one size: half a power of ten either side of it
const about = (size: number): { from: number; to: number } => ({ from: size / Math.sqrt(10), to: size * Math.sqrt(10) })

export const journey = defineJourney({
  id: 'space',
  name: 'Space',
  line: 'How big',
  rules: ['fuse'],
  levels: [shells, splinter, greenwood, theBelt],
  along: 'size',
  span: { from: 1e-18, to: 1e26, home: 1 },
  rungs: [
    { id: 'quantum', name: 'Quantum', from: 1e-18, to: 1e-15 },
    { id: 'atom', name: 'Atom', ...about(1e-10) },
    { id: 'molecule', name: 'Molecule', ...about(1e-9) },
    { id: 'cell', name: 'Cell', from: 1e-6, to: 1e-5 },
    { id: 'material', name: 'Material', from: 1e-3, to: 1 },
    { id: 'creature', name: 'Creature', from: 1, to: 1e4 },
    { id: 'people', name: 'People', from: 1, to: 1e5 },
    { id: 'planet', name: 'Planet', ...about(1e7) },
    { id: 'system', name: 'System', from: 1e11, to: 1e13 },
    { id: 'star', name: 'Star', from: 1e9, to: 1e16 },
    { id: 'galaxy', name: 'Galaxy', ...about(1e21) },
    { id: 'cosmos', name: 'Cosmos', from: 1e26 / Math.sqrt(10), to: 1e26 },
  ],
  // Between two of its levels the whole mass fuses into one unit, and the view pulls back from it through every
  // power of ten between the two levels' sizes, a frame for each, at one steady rate
  passage: {
    along: 'size',
    steps: [{ ticks: 60, beats: [{ kind: 'fuse' }] }, { beats: [{ kind: 'pullback' }] }],
  },
})
