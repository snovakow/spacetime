import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { levelWith } from '../fixture.ts'
import { merge, ranks } from '../formation.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { form } from './form.ts'

const open = levelWith({ gates: [], pickups: [] })
const { spacing } = kinds.formations.rows.tuning
const { margin } = form.tuning

const drive = (run: Run, ticks: number, steer = 0): void => {
  for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer, pace: 0 })
}

const places = (run: Run): { s: number; x: number }[] => Array.from({ length: run.world.units.count }, (_, row) => ({ s: run.world.units.s[row], x: run.world.units.x[row] }))

// Where each unit's slot stands in the world, for a mass in a lane of the width given
function slots(run: Run, lane: number, middle = run.world.centre.x): { s: number; x: number }[] {
  const { centre, heading, units } = run.world
  return Array.from({ length: units.count }, (_, row) => {
    const out = { s: 0, x: 0 }
    kinds.formations.rows.slot(row, units.count, 1, lane, {}, kinds.formations.rows.tuning, out)
    return { s: centre.s + heading * out.s, x: middle + out.x }
  })
}

await test('the units drawn follow the count, by rank', () => {
  const few = createRun(open, { seed: 1, mass: 37 })
  assert.equal(few.world.units.count, 37)
  assert.ok(few.world.units.strength.subarray(0, 37).every((strength) => strength === 1))

  // Past the most that may be drawn, tens stand as one of the next rank, and the ranks add up to the count
  const many = createRun(open, { seed: 1, mass: 2500, tuning: { capacity: { units: 300 } } })
  const wanted = new Uint32Array(8)
  const drawn = ranks(2500, 300, wanted)
  const units = many.world.units
  assert.equal(units.count, drawn)
  assert.ok(units.count <= 300)
  let worth = 0
  const held = new Uint32Array(8)
  for (let row = 0; row < units.count; row++) {
    assert.equal(units.strength[row], merge ** units.type[row], 'a unit is worth ten to its rank')
    worth += units.strength[row]
    held[units.type[row]] += 1
  }
  assert.equal(worth, 2500)
  assert.deepEqual(held, wanted)

  // A count that changes by nothing of the step's own is followed when the formation is next kept
  many.world.count = 40
  drive(many, 1)
  assert.equal(units.count, 40)
  assert.ok(units.type.subarray(0, 40).every((rank) => rank === 0))
  many.world.count = 0
  drive(many, 1)
  assert.equal(units.count, 0)
})

await test('held steady the mass closes up: every unit comes to its slot, and is carried along with the centre', () => {
  const run = createRun(open, { seed: 1, mass: 50 })
  drive(run, 180)
  const at = places(run)
  slots(run, 8 - 2 * margin).forEach((slot, row) => {
    assert.ok(Math.abs(at[row].s - slot.s) < 1e-3, `unit ${row} stands ${at[row].s - slot.s} off its slot along the strip`)
    assert.ok(Math.abs(at[row].x - slot.x) < 1e-3)
  })
  // At a steady speed no unit lags its slot, so the foremost unit stands where the formation puts it
  drive(run, 60)
  const later = places(run)
  later.forEach((unit, row) => assert.ok(Math.abs(unit.s - at[row].s - 10) < 1e-3))
})

await test('swerving, the mass trails: its units close on their slots at the rate the phase keeps', () => {
  assert.equal(form.tuning.ease, 8)
  assert.equal(tuning.phases.form.ease, 8)
  const run = createRun(open, { seed: 1 })
  drive(run, 60)
  // The centre is steered hard across, and the one unit follows it, behind
  const lag: number[] = []
  for (let tick = 0; tick < 15; tick++) {
    drive(run, 1, 1)
    lag.push(run.world.centre.x - run.world.units.x[0])
  }
  assert.ok(lag.every((behind) => behind > 0), 'the unit trails the centre')
  assert.ok(lag[14] > lag[0])
  // Each tick it covers the same share of what is left, which is the rate
  const share = 1 - Math.exp(-8 * tickLength)
  const before = run.world.units.x[0]
  drive(run, 1, 1)
  assert.ok(Math.abs(run.world.units.x[0] - (before + (run.world.centre.x - before) * share)) < 1e-5)
  // Held steady again, it closes up
  drive(run, 120, 1)
  assert.ok(Math.abs(run.world.units.x[0] - (4 - margin)) < 1e-3)
})

await test('where a run back turns, the formation trails its new heading', () => {
  const back = levelWith({ gates: [], pickups: [], turn: { at: 300, to: 100 } })
  // Seven stand as a row of four with a row of three behind it
  const run = createRun(back, { seed: 1, mass: 7 })
  drive(run, 600)
  const centreOut = run.world.centre.s
  const out = places(run).map((unit) => unit.s - centreOut)
  assert.ok(out.slice(0, 4).every((s) => Math.abs(s - spacing / 2) < 1e-3), 'on the way out the row of four leads, towards the far end')
  assert.ok(out.slice(4).every((s) => Math.abs(s + spacing / 2) < 1e-3))

  drive(run, 1500)
  assert.equal(run.world.heading, -1)
  const centreBack = run.world.centre.s
  const after = places(run).map((unit) => unit.s - centreBack)
  assert.ok(after.slice(0, 4).every((s) => Math.abs(s + spacing / 2) < 1e-3), 'on the way back it leads still, now towards the near end')
  assert.ok(after.slice(4).every((s) => Math.abs(s - spacing / 2) < 1e-3), 'and the short row trails, on the far side')
  slots(run, 8 - 2 * margin).forEach((slot, row) => assert.ok(Math.abs(places(run)[row].s - slot.s) < 1e-3))
})

await test('the mass fits the lane it stands in, and stretches through a gap', () => {
  // Two walls leave a lane two units wide down the middle, from 100 to 200
  const gap = levelWith({ gates: [], pickups: [], strip: { length: 500, width: 8, walls: [{ s: [100, 200], x: -1 }, { s: [100, 200], x: 1 }] } })
  const run = createRun(gap, { seed: 1, mass: 120 })
  drive(run, 420)
  const outside = places(run)
  const wide = Math.max(...outside.map((unit) => unit.x)) - Math.min(...outside.map((unit) => unit.x))
  const long = Math.max(...outside.map((unit) => unit.s)) - Math.min(...outside.map((unit) => unit.s))
  assert.ok(wide > 5, `on open ground it stands ${wide} wide`)

  // On the way in and all the way through, no unit beside a wall stands on the far side of it or against it
  let longest = 0
  for (let tick = 420; tick < 1500; tick++) {
    drive(run, 1)
    const now = places(run)
    for (const unit of now) {
      if (unit.s >= 100 && unit.s <= 200) assert.ok(unit.x >= -1 + margin - 1e-6 && unit.x <= 1 - margin + 1e-6, `tick ${tick}: a unit at ${unit.s} stands at ${unit.x}`)
    }
    if (run.world.centre.s > 140 && run.world.centre.s < 160) longest = Math.max(longest, Math.max(...now.map((unit) => unit.s)) - Math.min(...now.map((unit) => unit.s)))
  }
  assert.ok(longest > 3 * long, `in the gap it stands ${longest} long, and on open ground ${long}`)
  const through = places(run)
  assert.ok(Math.max(...through.map((unit) => unit.x)) - Math.min(...through.map((unit) => unit.x)) > 5, 'past the gap it spreads again')
})

await test('a mass steered to the strip\'s edge stays whole inside it', () => {
  const run = createRun(open, { seed: 1, mass: 120 })
  drive(run, 240, -1)
  assert.equal(run.world.centre.x, -4)
  const at = places(run)
  assert.ok(at.every((unit) => unit.x >= -4 + margin - 1e-6))
  // No unit is pressed against another: the whole formation stands in from the edge
  const low = Math.min(...slots(run, 8 - 2 * margin, 0).map((slot) => slot.x))
  slots(run, 8 - 2 * margin, -4 + margin - low).forEach((slot, row) => assert.ok(Math.abs(at[row].x - slot.x) < 1e-3))
})

await test('a level names its formation, and one whose tables hold none of that name keeps its units at the centre', () => {
  // A formation made here: a single file along the strip
  const tables: Kinds = { ...kinds, formations: { file: { built: true, tuning: { step: 1 }, slot: (index, _count, _spread, _lane, _spec, numbers: { step: number }, out) => void ((out.s = -index * numbers.step), (out.x = 0)) } } }
  const filed = createRun(levelWith({ gates: [], pickups: [], formation: { kind: 'file' } }), { seed: 1, mass: 5, kinds: tables })
  drive(filed, 180)
  places(filed).forEach((unit, row) => {
    assert.ok(Math.abs(unit.s - (filed.world.centre.s - row)) < 1e-3)
    assert.ok(Math.abs(unit.x) < 1e-6)
  })
  const bare = createRun(open, { seed: 1, mass: 5, kinds: { ...kinds, formations: {} } })
  drive(bare, 180)
  for (const unit of places(bare)) assert.ok(Math.abs(unit.s - bare.world.centre.s) < 1e-3 && Math.abs(unit.x) < 1e-6)
})
