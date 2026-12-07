import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawTile } from '../tile.ts'
import type { Canvas2D } from '../tile.ts'
import { allowed, apart, brightness, life, onsets, tile } from './arcs.ts'

// A context that draws nothing and counts the strokes it was asked for
function fake(): { context: Canvas2D; strokes: () => number } {
  let strokes = 0
  const gradient = { addColorStop() {} }
  const none = (): void => {}
  const context: Canvas2D = {
    fillStyle: '', strokeStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, lineCap: 'butt',
    lineJoin: 'miter', shadowBlur: 0, shadowColor: '', font: '', textAlign: 'start', textBaseline: 'alphabetic',
    save: none, restore: none, translate: none, rotate: none, scale: none, setTransform: none, beginPath: none, closePath: none,
    moveTo: none, lineTo: none, quadraticCurveTo: none, bezierCurveTo: none, arc: none, ellipse: none, rect: none, fill: none,
    stroke() {
      strokes++
    },
    clip: none, fillRect: none, strokeRect: none, clearRect: none, fillText: none,
    measureText: () => ({ width: 0 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    drawImage: none,
  }
  return { context, strokes: () => strokes }
}

// The most strikes that begin in any sixty ticks, a second, round a loop
function busiest(begins: readonly number[], loop: number): number {
  let most = 0
  for (let from = 0; from < loop; from++) {
    let count = 0
    for (const onset of begins) if ((((onset - from) % loop) + loop) % loop < 60) count++
    most = Math.max(most, count)
  }
  return most
}

await test('however many strikes are asked for, no second of a loop holds more than three', () => {
  for (const loop of [256, 512, 1024]) {
    assert.equal(allowed(loop), Math.floor(loop / apart))
    for (let asked = 0; asked <= allowed(loop) + 10; asked++) {
      const begins = onsets(asked, loop)
      assert.equal(begins.length, Math.min(asked, allowed(loop)))
      assert.ok(busiest(begins, loop) <= 3, `${asked} asked of a loop of ${loop}`)
      for (const onset of begins) assert.equal(onset % 2, 0)
    }
  }
  assert.equal(allowed(256), 12)
})

await test('a strike is brightest as it begins and gone once its life has passed, past the loop as within it', () => {
  assert.equal(brightness(40, 40, 256), 1)
  assert.ok(brightness(44, 40, 256) < 1 && brightness(44, 40, 256) > 0)
  assert.equal(brightness(40 + life, 40, 256), 0)
  assert.ok(brightness(2, 250, 256) > 0)
  assert.equal(brightness(39, 40, 256), 0)
})

await test('the tile flashes no faster than the rule, drawn step by step', () => {
  const spec = tile({ forks: 2 })
  const loop = spec.loop ?? 256
  const lit: number[] = []
  for (let tick = 0; tick < loop; tick += 2) {
    const { context, strokes } = fake()
    spec.draw(context, 64, tick, {})
    if (strokes() > 0) lit.push(tick)
  }
  // A strike begins on a lit step whose step before was dark, and is lit for its life
  const begins = lit.filter((tick) => !lit.includes((tick - 2 + loop) % loop))
  assert.ok(begins.length > 0)
  assert.ok(busiest(begins, loop) <= 3)
})

await test('where motion is stilled, the tile holds one frame of a strike', () => {
  const spec = tile()
  assert.notEqual(spec.still, undefined)
  const { context, strokes } = fake()
  const drawn = drawTile(spec, context, 64, {}, { still: true })
  assert.equal(drawn.to(0), true)
  const first = strokes()
  assert.ok(first > 0, 'the frame held shows a strike')
  for (let tick = 1; tick < 600; tick += 7) assert.equal(drawn.to(tick), false)
  assert.equal(strokes(), first)
  // Unstilled, it is drawn anew as the ticks go
  const moving = drawTile(spec, fake().context, 64, {})
  assert.equal(moving.to(0), true)
  assert.equal(moving.to(2), true)
  assert.equal(moving.to(3), false)
})
