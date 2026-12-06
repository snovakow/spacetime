import assert from 'node:assert/strict'
import test from 'node:test'
import { tickLength } from '../clock.ts'
import { fixtureLevel, levelWith } from '../fixture.ts'
import { merge, ranks } from '../formation.ts'
import type { Kinds } from '../registry.ts'
import { kinds } from '../registry.ts'
import type { Run } from '../run.ts'
import { createRun } from '../run.ts'
import { tuning } from '../tuning.ts'
import { form, halfDepth } from './form.ts'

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

await test('the depth of the mass is followed tick by tick, and never faster than the rate the phase keeps', () => {
  assert.equal(form.tuning.settle, 1)
  assert.equal(tuning.phases.form.settle, 1)
  const most = form.tuning.settle * tickLength

  // The measure is half the depth of a mass spread evenly: twice the mean of how far its units stand from its
  // centre. A mass that has closed up is followed at just that, but for how finely a place is kept
  const steady = createRun(open, { seed: 1, mass: 300 })
  drive(steady, 900)
  const centre = steady.world.centre.s
  const measured = (2 * places(steady).reduce((sum, unit) => sum + Math.abs(unit.s - centre), 0)) / 300
  assert.ok(measured > 1, `a mass of 300 measures ${measured}`)
  assert.ok(Math.abs(halfDepth(steady.world) - measured) < 1e-12)
  assert.ok(Math.abs(steady.world.depth[1] - measured) < 1e-4)
  assert.ok(Math.abs(steady.world.depth[0] - measured) < 1e-4)

  // The pilot's run of the fixture, whose gates swell the mass and cut it. After each tick the world holds where
  // the followed depth stood a tick ago and where it stands now, the two no more than a tick of the rate apart.
  // What it closes on is the mass as the tick's first frame draws it: the units it holds once the tick is done,
  // each where it stood a tick ago, about where the centre stood
  const run = createRun(fixtureLevel, { seed: 1, pilot: true })
  let was = run.world.depth[1]
  let atRate = 0
  let slower = 0
  let jumps = 0
  let deepest = 0
  for (let tick = 0; tick < 3000; tick++) {
    const stood = halfDepth(run.world)
    drive(run, 1)
    const { units, centre: middle } = run.world
    const [last, now] = run.world.depth
    assert.equal(last, was, `tick ${tick}: where it stood a tick ago`)
    assert.ok(Math.abs(now - last) <= most * (1 + 1e-9), `tick ${tick}: moved ${now - last}`)
    let sum = 0
    for (let row = 0; row < units.count; row++) sum += Math.abs(units.lastS[row] - middle.lastS)
    const drawn = units.count > 0 ? (2 * sum) / units.count : 0
    assert.ok(Math.abs(now - (was + Math.max(-most, Math.min(most, drawn - was)))) < 1e-12, `tick ${tick}: closed on ${drawn}`)
    if (Math.abs(now - last) >= most * (1 - 1e-9)) atRate += 1
    else if (now !== last) slower += 1
    // What is measured may move many times as far in a tick, where a gate sets new units down at the centre
    if (Math.abs(halfDepth(run.world) - stood) > 10 * most) jumps += 1
    deepest = Math.max(deepest, now)
    was = now
  }
  assert.ok(atRate > 100, `${atRate} ticks at the rate`)
  assert.ok(slower > 100, `${slower} ticks slower than the rate`)
  assert.ok(jumps > 0, `${jumps} ticks in which the measure jumped`)
  assert.ok(deepest > 1, `the deepest it was followed at is ${deepest}`)

  // A gate's new units are set down at the centre, and the followed depth turns towards them in the tick that
  // gains them: by the frame that first shows them, and not a tick after it
  const gated = createRun(levelWith({ gates: [{ kind: 'add', by: 200, s: 100, x: 0, width: 7 }], pickups: [] }), { seed: 1, mass: 300 })
  while (gated.count === 300) drive(gated, 1)
  const [before, after] = gated.world.depth
  assert.ok(before > 1)
  assert.ok(Math.abs(after - (before - most)) < 1e-12, `it stood at ${before} and stands at ${after}`)

  // With no unit left there is no depth to follow, and it settles to none at the same rate
  const lost = createRun(open, { seed: 1, mass: 300 })
  drive(lost, 600)
  const had = lost.world.depth[1]
  lost.world.count = 0
  drive(lost, 2)
  assert.equal(lost.world.units.count, 0)
  assert.ok(Math.abs(lost.world.depth[1] - (had - 2 * most)) < 1e-12)
})

await test('the followed depth is the same at the same tick, whatever frames led to it', () => {
  const idle = { steer: 0, pace: 0 }
  const upTo = 3000
  // A tick at a time: the followed depth after every tick
  const stepped = createRun(fixtureLevel, { seed: 1, pilot: true })
  const byTick = [stepped.world.depth[1]]
  for (let tick = 0; tick < upTo; tick++) {
    stepped.advance(tickLength, idle)
    byTick.push(stepped.world.depth[1])
  }

  // Frames counted in quarters of a tick: ones that fall between ticks, ones that take two ticks at once, three,
  // and five, which is the most a frame takes, and ones of every length up to that, mixed
  const patterns: readonly { readonly name: string; readonly quarters: (frame: number) => number; readonly most: number }[] = [
    { name: 'half a tick a frame', quarters: () => 2, most: 1 },
    { name: 'three quarters of a tick a frame', quarters: () => 3, most: 1 },
    { name: 'two ticks a frame', quarters: () => 8, most: 2 },
    { name: 'three ticks a frame', quarters: () => 12, most: 3 },
    { name: 'five ticks a frame', quarters: () => 20, most: 5 },
    { name: 'frames of a quarter of a tick to five ticks, mixed', quarters: (frame) => 1 + ((frame * 7919 + ((frame * 31) % 17)) % 20), most: 5 },
  ]
  assert.equal(tuning.maxSteps, 5)
  for (const { name, quarters, most } of patterns) {
    const run = createRun(fixtureLevel, { seed: 1, pilot: true })
    let longest = 0
    let read = 0
    for (let frame = 0; run.tick < upTo - 5; frame++) {
      const took = run.advance(quarters(frame) / 240, idle)
      longest = Math.max(longest, took)
      if (took === 0) continue
      assert.equal(run.world.depth[1], byTick[run.tick], `${name}: at tick ${run.tick}`)
      assert.equal(run.world.depth[0], byTick[run.tick - 1], `${name}: a tick before tick ${run.tick}`)
      read += 1
    }
    assert.equal(longest, most, `${name}: the most ticks a frame took`)
    assert.ok(read >= (upTo - 10) / most, `${name}: ${read} frames read`)
  }
})

await test('a run takes the measure of its own mass whole as it is made', () => {
  // A run played until its mass stands deep
  const first = createRun(fixtureLevel, { seed: 1, pilot: true })
  drive(first, 2400)
  assert.ok(first.world.depth[1] > 1)
  // The same level begun again: its mass is drawn up at its centre, which measures nothing, and the depth is
  // that at once, and neither eased from where the run before left its own nor moved by it
  const again = createRun(fixtureLevel, { seed: 1, pilot: true })
  assert.equal(halfDepth(again.world), 0)
  assert.deepEqual([...again.world.depth], [0, 0])
  // And a run started at a count is whole as well: both numbers are what its mass measures
  const many = createRun(open, { seed: 1, mass: 300 })
  assert.deepEqual([...many.world.depth], [halfDepth(many.world), halfDepth(many.world)])
  // From there it is followed as in any tick: the first tick's first frame draws the mass at its centre still,
  // and the second's draws it spread
  drive(many, 1)
  assert.ok(halfDepth(many.world) > tickLength)
  assert.deepEqual([...many.world.depth], [0, 0])
  drive(many, 1)
  assert.deepEqual([...many.world.depth], [0, form.tuning.settle * tickLength])
  assert.ok(first.world.depth[1] > 1, 'the run before keeps its own')
})
