import assert from 'node:assert/strict'
import test from 'node:test'
import { rows } from './rows.ts'

const gap = rows.tuning.spacing

// Every slot of a mass of this many, in a lane this wide
function slots(count: number, lane: number, spread = 1, numbers = rows.tuning): { s: number; x: number }[] {
  return Array.from({ length: count }, (_, index) => {
    const out = { s: Number.NaN, x: Number.NaN }
    rows.slot(index, count, spread, lane, {}, numbers, out)
    return out
  })
}

const depthOf = (all: readonly { s: number }[]): number => Math.max(...all.map((one) => one.s)) - Math.min(...all.map((one) => one.s))
const widthOf = (all: readonly { x: number }[]): number => Math.max(...all.map((one) => one.x)) - Math.min(...all.map((one) => one.x))

const counts = [1, 2, 3, 7, 10, 33, 100, 260]
const lanes = [0, 0.3, 0.42, 1, 3.6, 7.6, 11.6, 40]
const spreads = [0.5, 1, 2.5]

await test('slots never overlap', () => {
  for (const count of counts) {
    for (const lane of lanes) {
      for (const spread of spreads) {
        const all = slots(count, lane, spread)
        for (let a = 0; a < count; a++) {
          for (let b = a + 1; b < count; b++) {
            const apart = Math.hypot(all[a].s - all[b].s, all[a].x - all[b].x)
            assert.ok(apart >= gap * spread - 1e-9, `${count} in a lane of ${lane}, spread ${spread}: slots ${a} and ${b} stand ${apart} apart`)
          }
        }
      }
    }
  }
})

await test('a full mass has a slot of its own for every unit', () => {
  for (const lane of [0.3, 3.6, 7.6, 11.6]) {
    const all = slots(1500, lane)
    // Every slot is a whole number of half spacings from the centre each way, so a slot is told by two numbers
    const told = new Set(all.map((one) => `${Math.round((one.s / gap) * 2)} ${Math.round((one.x / gap) * 2)}`))
    assert.equal(told.size, 1500, `a lane of ${lane}`)
    for (const one of all) {
      assert.ok(Math.abs((one.s / gap) * 2 - Math.round((one.s / gap) * 2)) < 1e-6)
      assert.ok(Math.abs((one.x / gap) * 2 - Math.round((one.x / gap) * 2)) < 1e-6)
    }
  }
})

await test('slots always fit the lane', () => {
  for (const count of [...counts, 1500]) {
    for (const lane of lanes) {
      for (const spread of spreads) {
        for (const one of slots(count, lane, spread)) {
          assert.ok(Math.abs(one.x) <= lane / 2 + 1e-9, `${count} in a lane of ${lane}, spread ${spread}: a slot stands at ${one.x}`)
          assert.ok(Number.isFinite(one.s))
        }
      }
    }
  }
})

await test('the first row is foremost, a short last row is rearmost, and every row is centred', () => {
  const all = slots(7, 7.6)
  // Seven stand four abreast: a row of four, and a row of three behind it
  assert.deepEqual(all.map((one) => Math.round(one.s / gap * 2) / 2), [0.5, 0.5, 0.5, 0.5, -0.5, -0.5, -0.5])
  assert.deepEqual(all.map((one) => Math.round(one.x / gap * 2) / 2), [-1.5, -0.5, 0.5, 1.5, -1, 0, 1])
  for (const count of counts) {
    const byRow = new Map<number, number[]>()
    for (const one of slots(count, 7.6)) byRow.set(Math.round(one.s * 1000), [...(byRow.get(Math.round(one.s * 1000)) ?? []), one.x])
    for (const across of byRow.values()) assert.ok(Math.abs(across.reduce((sum, x) => sum + x, 0)) < 1e-9)
    const mass = slots(count, 7.6)
    assert.ok(Math.abs(Math.max(...mass.map((one) => one.s)) + Math.min(...mass.map((one) => one.s))) < 1e-9, 'the mass stands about its centre')
  }
  assert.deepEqual(slots(1, 7.6), [{ s: 0, x: 0 }])
})

await test('on open ground the mass spreads, and through a gap it stretches', () => {
  const open = slots(200, 40)
  const lane = slots(200, 3.6)
  const gapOnly = slots(200, 0.3)
  assert.ok(widthOf(open) > depthOf(open), 'on open ground it is wider than deep')
  assert.ok(widthOf(lane) <= 3.6 && depthOf(lane) > depthOf(open), 'in a lane it is narrower and longer')
  assert.equal(widthOf(gapOnly), 0)
  assert.ok(Math.abs(depthOf(gapOnly) - 199 * gap) < 1e-9, 'in a gap too narrow for two it is one abreast')
})

await test('a factor on the spacing draws the mass in or out, and the numbers are the run\'s own', () => {
  const tight = slots(50, 40, 0.5)
  const loose = slots(50, 40, 2)
  assert.ok(Math.abs(widthOf(loose) - 4 * widthOf(tight)) < 1e-9)
  assert.ok(Math.abs(depthOf(loose) - 4 * depthOf(tight)) < 1e-9)
  const wider = slots(50, 40, 1, { spacing: 1, wide: 8 })
  assert.equal(widthOf(wider), 19)
  assert.equal(depthOf(wider), 2)
})

await test('rows takes no data, and a mass of none or a spacing of none gives the centre', () => {
  const out = { s: 5, x: 5 }
  rows.slot(0, 0, 1, 8, {}, rows.tuning, out)
  assert.deepEqual(out, { s: 0, x: 0 })
  rows.slot(3, 10, 0, 8, {}, rows.tuning, out)
  assert.deepEqual(out, { s: 0, x: 0 })
  assert.equal('validate' in rows, false)
})
