import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAtlas, createGlyphs, fontOf, glyphs, pack } from './atlas.ts'
import type { Slot } from './atlas.ts'
import type { Canvas2D } from './tile.ts'

// A context that draws nothing and notes what it was asked to write, every glyph ten pixels wide
function fake(): { context: Canvas2D; written: { text: string; x: number; y: number; font: string }[] } {
  const written: { text: string; x: number; y: number; font: string }[] = []
  const gradient = { addColorStop() {} }
  const context: Canvas2D = {
    fillStyle: '',
    strokeStyle: '',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    shadowBlur: 0,
    shadowColor: '',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    fill() {},
    stroke() {},
    clip() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText(text, x, y) {
      written.push({ text, x, y, font: context.font })
    },
    measureText: (text) => ({ width: text.length * 10 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    drawImage() {},
  }
  return { context, written }
}

const overlap = (a: Slot, b: Slot, gap: number): boolean => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap

await test('pictures are packed apart, inside the atlas, each in the slot of its own size', () => {
  const sizes = Array.from({ length: 60 }, (_, place) => ({ width: 8 + ((place * 7) % 23), height: 10 + ((place * 5) % 17) }))
  const { height, slots } = pack(sizes, 256, 2)
  assert.equal(slots.length, sizes.length)
  slots.forEach((slot, place) => {
    assert.equal(slot.width, sizes[place].width)
    assert.equal(slot.height, sizes[place].height)
    assert.ok(slot.x >= 2 && slot.x + slot.width + 2 <= 256, `slot ${place} runs off the atlas across`)
    assert.ok(slot.y >= 2 && slot.y + slot.height + 2 <= height, `slot ${place} runs off the atlas down`)
    for (let other = 0; other < place; other++) assert.ok(!overlap(slot, slots[other], 2), `slots ${place} and ${other} stand within the gap of one another`)
  })
})

await test('packing is the same every time, and takes no more shelves than the pictures need', () => {
  const sizes = Array.from({ length: 10 }, () => ({ width: 20, height: 30 }))
  assert.deepEqual(pack(sizes, 256, 2), pack(sizes, 256, 2))
  // Ten pictures 20 wide with a gap of 2 stand on one shelf of 256
  assert.equal(pack(sizes, 256, 2).height, 34)
  // On a shelf of 100 four stand abreast, so ten take three shelves
  assert.equal(pack(sizes, 100, 2).height, 2 + 3 * 32)
  assert.deepEqual(pack([], 64, 2), { height: 4, slots: [] })
})

await test('an atlas is a power of two high, and draws each picture at its slot', () => {
  const drawn: [string, number, number][] = []
  const picture = (name: string, width: number, height: number) => ({ width, height, draw: (_: Canvas2D, x: number, y: number) => void drawn.push([name, x, y]) })
  const atlas = createAtlas({ a: picture('a', 40, 20), b: picture('b', 40, 50), c: picture('c', 40, 20) }, 64)
  assert.equal(atlas.width, 64)
  assert.equal(atlas.height, 128)
  assert.equal(atlas.slot('none'), undefined)
  atlas.draw(fake().context)
  assert.equal(drawn.length, 3)
  for (const [name, x, y] of drawn) assert.deepEqual([x, y], [atlas.slot(name)?.x, atlas.slot(name)?.y])
  // The tallest is packed first, and each of the three has a shelf to itself at this width
  assert.deepEqual([atlas.slot('b')?.y, atlas.slot('a')?.y, atlas.slot('c')?.y], [2, 54, 76])
})

await test('a font is written with its weight first, then its size', () => {
  assert.equal(fontOf('700 system-ui, sans-serif', 64), '700 64px system-ui, sans-serif')
  assert.equal(fontOf('bold Georgia', 32), 'bold 32px Georgia')
  assert.equal(fontOf('system-ui', 48), '48px system-ui')
})

await test('the glyphs hold the digits, the gates\' signs and the letters, each once', () => {
  assert.equal(new Set(glyphs).size, Array.from(glyphs).length)
  for (const glyph of '0123456789+−×÷AZaz') assert.ok(glyphs.includes(glyph), `${glyph} is missing`)
})

await test('every glyph has a slot a line high, an advance, and is drawn once inside its slot', () => {
  const { context, written } = fake()
  const atlas = createGlyphs(context, '700 system-ui', 40, 512)
  assert.equal(atlas.line, 52)
  assert.equal(atlas.before, 4)
  assert.equal(written.length, 0)
  for (const glyph of glyphs) {
    const slot = atlas.slot(glyph)
    assert.ok(slot, `${glyph} has no slot`)
    assert.equal(slot.height, atlas.line)
    assert.equal(slot.width, 10 + 2 * atlas.before)
    assert.equal(atlas.advance(glyph), 10)
  }
  assert.equal(atlas.advance(' '), 10)
  assert.equal(atlas.slot(' '), undefined)
  assert.equal(atlas.advance('€'), 0)

  atlas.draw(context)
  assert.equal(written.length, Array.from(glyphs).length)
  for (const { text, x, y, font } of written) {
    const slot = atlas.slot(text)
    assert.ok(slot)
    assert.equal(font, '700 40px system-ui')
    assert.equal(x, slot.x + atlas.before)
    assert.equal(y, slot.y + 39)
  }
})
