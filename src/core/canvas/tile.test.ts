import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as arcs from './effects/arcs.ts'
import * as lattice from './effects/lattice.ts'
import * as layers from './effects/layers.ts'
import * as lights from './effects/lights.ts'
import * as links from './effects/links.ts'
import * as ribbons from './effects/ribbons.ts'
import * as trails from './effects/trails.ts'
import { drawTile } from './tile.ts'
import type { Canvas2D, TileSpec } from './tile.ts'

// A context that draws nothing
const none = (): void => {}
const gradient = { addColorStop() {} }
const context: Canvas2D = {
  fillStyle: '', strokeStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, lineCap: 'butt',
  lineJoin: 'miter', shadowBlur: 0, shadowColor: '', font: '', textAlign: 'start', textBaseline: 'alphabetic',
  save: none, restore: none, translate: none, rotate: none, scale: none, setTransform: none, beginPath: none, closePath: none,
  moveTo: none, lineTo: none, quadraticCurveTo: none, bezierCurveTo: none, arc: none, ellipse: none, rect: none, fill: none,
  stroke: none, clip: none, fillRect: none, strokeRect: none, clearRect: none, fillText: none,
  measureText: () => ({ width: 0 }),
  createLinearGradient: () => gradient,
  createRadialGradient: () => gradient,
  drawImage: none,
}

// A tile that notes every tick it is drawn for
function noting(moves: boolean, loop?: 256 | 512, still?: number): { spec: TileSpec; drawn: number[] } {
  const drawn: number[] = []
  return { spec: { moves, loop, still, draw: (_context, _size, tick) => void drawn.push(tick) }, drawn }
}

await test('a tile is warmed by a whole loop of steps, in order, ending at the tick it is first shown for', () => {
  const { spec, drawn } = noting(true)
  const tile = drawTile(spec, context, 16, {})
  assert.equal(tile.drawn, -1)
  assert.equal(tile.to(11), true)
  assert.equal(drawn.length, 128)
  assert.deepEqual(drawn.slice(0, 3), [12, 14, 16])
  assert.equal(drawn.at(-1), 10)
  assert.equal(tile.drawn, 10)
})

await test('every step since the last drawn is drawn in order, and none where the tick has not moved on a step', () => {
  const { spec, drawn } = noting(true, 512)
  const tile = drawTile(spec, context, 16, {})
  tile.to(0)
  drawn.length = 0
  assert.equal(tile.to(1), false)
  assert.equal(tile.to(2), true)
  assert.equal(tile.to(9), true)
  assert.deepEqual(drawn, [2, 4, 6, 8])
  drawn.length = 0
  tile.to(514)
  assert.deepEqual(drawn, Array.from({ length: 253 }, (_, step) => 10 + step * 2).map((tick) => tick % 512))
})

await test('a second tile steps a tick behind the first, and over 120 ticks each changes 60 times', () => {
  const first = drawTile(noting(true).spec, context, 16, {})
  const second = drawTile(noting(true).spec, context, 16, {}, { slot: 1 })
  first.to(0)
  second.to(0)
  let a = 0
  let b = 0
  for (let tick = 1; tick <= 120; tick++) {
    const changedA = first.to(tick)
    const changedB = second.to(tick)
    assert.ok(!(changedA && changedB))
    if (changedA) a++
    if (changedB) b++
  }
  assert.equal(a, 60)
  assert.equal(b, 60)
})

await test('a tile that does not move is drawn once, for tick 0, and one stilled once, for its still tick', () => {
  const still = noting(false)
  const tile = drawTile(still.spec, context, 16, {})
  assert.equal(tile.to(37), true)
  for (let tick = 38; tick < 160; tick++) assert.equal(tile.to(tick), false)
  assert.deepEqual(still.drawn, [0])
  const held = noting(true, undefined, 41)
  const stilled = drawTile(held.spec, context, 16, {}, { still: true })
  assert.equal(stilled.to(3), true)
  assert.equal(stilled.to(90), false)
  assert.deepEqual(held.drawn, [40])
  // One that names no still tick moves under stilled motion as anywhere
  const free = noting(true)
  const moving = drawTile(free.spec, context, 16, {}, { still: true })
  moving.to(0)
  assert.equal(moving.to(2), true)
})

await test('a technique says it is light only where it fades a trail and is given no ground', () => {
  const trailing = (under?: string): TileSpec[] => [
    trails.tile({ under }),
    trails.tile({ kind: 'swirl', under }),
    ribbons.tile({ under }),
    lattice.tile({ under }),
    lights.tile({ kind: 'liquid', under }),
    links.tile({ kind: 'stars', under }),
  ]
  for (const spec of trailing()) assert.equal(spec.light, true)
  for (const spec of trailing('#102030')) assert.equal(spec.light, undefined)
  const still = (under?: string): TileSpec[] => [
    lights.tile({ under }),
    links.tile({ under }),
    arcs.tile({ under }),
    layers.tile({ layers: [{ colour: '#334455', height: 0.4, rough: 0.1, slide: 1 }], under }),
  ]
  for (const spec of [...still(), ...still('#102030')]) assert.equal(spec.light, undefined)
})
