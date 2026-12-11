import assert from 'node:assert/strict'
import test from 'node:test'
import type { Result, Run, World } from '../../../../core/index.ts'
import { checkLevel, createRun, isBuilt, playThrough, tickLength, validateLevel } from '../../../../core/index.ts'
import { level } from './level.ts'

const { play } = level
const turn = play.turn ?? { at: 0, to: 0 }
const groups = play.bodies ?? []
const horde = groups.length - 1
// The squad that stands behind the rope
const squad = 4
// How far apart the bodies of a group are laid
const apart = 0.42

// The two ticks of the pilot's run, on the first seed, that the level is held at to be measured.
//
// The first is the tick at which the mass first draws 1,500 units, the most it ever draws. It does so on the way
// out, with the horde still standing past the turn, and this many bodies stand in all: the horde, the four
// sentries and the six soldiers the pilot never came to, and nine of the two dozen who came down the middle
const full = { tick: 2310, bodies: 6019 }
// The second is the tick at which the horde stands nearest the mass: the least there ever is between the mass's
// centre and a body of the horde. The tree has fallen on its front by then, so what is left of it stands some way
// behind the column's tail
const nearest = { tick: 3223 }

// A run steered by hand: at each tick it steers for the place across the strip that the route gives for where
// the mass is and which way it is heading
function steered(route: (heading: 1 | -1, s: number, world: World) => number): Run {
  const run = createRun(level, { seed: 1 })
  while (!run.result) run.advance(tickLength, { steer: route(run.world.heading, run.world.centre.s, run.world) / (play.strip.width / 2), pace: 0 })
  return run
}

// How many bodies of each of the level's groups stand
function standing(world: World): number[] {
  const each = groups.map(() => 0)
  for (let row = 0; row < world.bodies.count; row++) each[world.bodies.group[row]] += 1
  return each
}

// The least there is between the mass's centre and a body of the horde
function gap(world: World): number {
  const crowd = world.bodies
  let least = Infinity
  for (let row = 0; row < crowd.count; row++) {
    if (crowd.group[row] === horde) least = Math.min(least, Math.hypot(crowd.s[row] - world.centre.s, crowd.x[row] - world.centre.x))
  }
  return least
}

// The pilot's run on the first seed, played once for every test that reads it: its result, its cues but for the
// shots and what they hit, and how the world stood at each of the moments a test asks about
interface Moment {
  tick: number
  count: number
  units: number
  bodies: number
  standing: number[]
  heading: 1 | -1
  turned: number
  centre: number
  // Where the middle of the horde stands, and the least there is between the mass's centre and a body of it
  horde: number
  gap: number
  // The strength and the place of the squad behind the rope
  squad: [strength: number, s: number]
}

function moment(run: Run): Moment {
  const world = run.world
  return {
    tick: run.tick,
    count: run.count,
    units: world.units.count,
    bodies: world.bodies.count,
    standing: standing(world),
    heading: world.heading,
    turned: world.turned,
    centre: world.centre.s,
    horde: world.groups[horde * 3 + 1],
    gap: gap(world),
    squad: [world.groups[squad * 3], world.groups[squad * 3 + 1]],
  }
}

const pilots = (() => {
  const run = createRun(level, { seed: 1, pilot: true })
  const cues: { kind: string; s: number; x: number; amount: number; tick: number }[] = []
  const start = moment(run)
  let seen = 0
  let first: Moment | null = null
  let filled: Moment | null = null
  let turned: Moment | null = null
  let woken = -1
  let roped: Moment | null = null
  let after: Moment | null = null
  let least: Moment | null = null
  // The horde's bodies the tree's fall took, and the tick it fell in
  let crushed = 0
  let fell = -1
  while (!run.result) {
    const before = standing(run.world)[horde]
    run.advance(tickLength, { steer: 0, pace: 0 })
    seen = run.cues.read(seen, (kind, s, x, amount, tick) => void (kind === 'shot' || kind === 'hit' || kind === 'kill' ? 0 : cues.push({ kind, s, x, amount, tick })))
    const world = run.world
    if (fell < 0 && world.setPieces[0].stage === 'done') {
      fell = run.tick - 1
      crushed = before - standing(world)[horde]
    }
    first ??= moment(run)
    if (!filled && world.units.count >= 1500) filled = moment(run)
    if (!roped && world.blockers[1].broken) roped = moment(run)
    if (roped && !after && run.tick === roped.tick + 30) after = moment(run)
    if (turned && woken < 0) {
      // The tick after the one that turned the mass: how many of the horde have moved towards it
      woken = 0
      for (let row = 0; row < world.bodies.count; row++) if (world.bodies.group[row] === horde && world.bodies.s[row] < world.bodies.lastS[row]) woken += 1
    }
    if (!turned && world.heading === -1) turned = moment(run)
    if (turned) {
      const now = gap(world)
      if (!least || now < least.gap) least = moment(run)
    }
  }
  if (!first || !filled || !turned || !roped || !after || !least) throw new Error("The pilot's run did not come to every moment the tests read")
  return {
    result: run.result,
    cues,
    start,
    first,
    full: filled,
    turned,
    woken,
    roped,
    after,
    least,
    crushed,
    fell,
    gates: run.world.gates.map((gate) => gate.taken),
    centre: run.world.centre.s,
    heading: run.world.heading,
    captain: run.world.boss?.health ?? 0,
  }
})()

// Kept to the right all the way: a run two tests read, played once
let keptRight: Run | null = null
const right = (): Run => (keptRight ??= steered(() => 2.6))

const line = (name: string, result: Result): string => `${name} ${result.finished ? 'finishes' : `is lost ${Math.round(result.progress * 100)}% along`}, count ${result.count}, ${result.stars} stars, ${result.ticks} ticks`

await test("the level's id is its folder's name", () => {
  assert.equal(level.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(level.name, 'Greenwood')
  assert.ok(isBuilt(level))
})

await test('the level validates', () => {
  assert.deepEqual(validateLevel(level), [])
})

await test('it is a run back: the turn at the head of the valley, and the finish half-way back', () => {
  assert.equal(turn.to, turn.at / 2)
  // So the turn falls two thirds of the way along the course, which takes a minute
  const course = 2 * turn.at - turn.to
  assert.equal(turn.at / course, 2 / 3)
  assert.equal(course / play.speed, 60)
  assert.ok(play.gates.every((gate) => gate.s < turn.at))
})

await test('it passes the checks every level shares, on five seeds', (t) => {
  assert.deepEqual(checkLevel(level), [])
  const unsteered = playThrough(level, { seed: 1, pilot: false })
  const worst = playThrough(level, { seed: 1, pilot: 'worst' })
  t.diagnostic(`greenwood, seed 1: ${line('the pilot', pilots.result)}; ${line('no steering', unsteered)}; ${line('worst-seeking', worst)}`)
})

await test('the mass fires, and its squads are counted: sentries who hold and soldiers who advance, and a horde that seeks and is not', () => {
  assert.deepEqual(play.verb, { kind: 'fire', arc: { range: 30 } })
  assert.deepEqual(Object.entries(play.cast ?? {}).map(([name, member]) => [name, member.kind]), [['sentry', 'hold'], ['soldier', 'advance'], ['horde', 'seek']])
  assert.deepEqual(groups.map((group) => [group.cast, group.count, group.counted === true]), [['sentry', 4, true], ['soldier', 6, true], ['soldier', 24, true], ['sentry', 40, true], ['soldier', 120, true], ['horde', 6000, false]])
  // The world holds every one of them, which takes more room than a level is given unasked
  const run = createRun(level, { seed: 1 })
  assert.equal(run.world.bodies.count, 6194)
  assert.deepEqual(standing(run.world), [4, 6, 24, 40, 120, 6000])
  assert.deepEqual([...run.world.groups].filter((_, at) => at % 3 === 0), [4, 6, 24, 40, 120, 6000])
})

await test('its horde is 6,000, held past the turn and woken by it', () => {
  const group = groups[horde]
  assert.deepEqual([group.cast, group.count, group.held], ['horde', 6000, true])
  assert.deepEqual(turn.frees, { bodies: [horde] })
  // Laid in rows the width of the road, every one of them past the turn and on the strip
  const abreast = Math.floor(group.width / apart) + 1
  const deep = Math.ceil(group.count / abreast)
  const rear = group.s + ((deep - 1) / 2) * apart
  const front = group.s - ((deep - 1) / 2) * apart
  assert.ok(front > turn.at + 30, `its front rank stands at ${front}, out of range of a mass at the turn`)
  assert.ok(rear < play.strip.length, `and its rear at ${rear}`)

  // It stands as it was laid until the tick of the turn, and runs from the tick after
  const { start, first, turned, woken } = pilots
  assert.equal(turned.tick, turned.turned + 1)
  assert.ok(Math.abs(turned.turned - 2400) <= 1, `it turned in tick ${turned.turned}`)
  assert.equal(turned.standing[horde], 6000)
  assert.equal(start.horde, group.s)
  assert.equal(turned.horde, first.horde, 'the turn has woken it, and it has not yet moved')
  assert.equal(woken, 6000, 'a tick on, every one of them is on its way to the mass')
})

await test(`in the pilot's run the mass first draws 1,500 units in tick ${full.tick}, while the horde stands, with ${full.bodies} bodies standing`, () => {
  const at = pilots.full
  assert.equal(at.tick, full.tick)
  assert.deepEqual([at.units, at.count], [1500, 1500])
  assert.equal(at.bodies, full.bodies)
  assert.deepEqual(at.standing, [4, 6, 9, 0, 0, 6000])
  // The horde stands: the mass has not turned, and the whole horde is where it stood after the first tick
  assert.deepEqual([at.heading, at.turned], [1, -1])
  assert.equal(at.horde, pilots.first.horde)
  assert.ok(at.centre < turn.at)
})

await test(`in the pilot's run the horde stands nearest the mass in tick ${nearest.tick}`, (t) => {
  const { least } = pilots
  t.diagnostic(`nearest in tick ${least.tick}: ${least.gap.toFixed(2)} from the centre, with ${least.bodies} bodies standing and a count of ${least.count}`)
  assert.equal(least.tick, nearest.tick)
  // The tree took its front, so what is left of it never comes up to the column's tail, which stands some
  // fifteen behind the centre
  assert.ok(least.gap > 15 && least.gap < 30, `the nearest body stood ${least.gap} from the centre`)
  assert.ok(least.bodies > 3000 && least.bodies < 4500, `with ${least.bodies} bodies standing`)
  assert.equal(least.heading, -1)
})

await test("the pilot's run turns once, takes the gates as they come, and finishes at the finish place with two stars", () => {
  const { cues, result } = pilots
  const of = (kind: string): number[][] => cues.filter((cue) => cue.kind === kind).map((cue) => [cue.s, cue.amount])
  assert.deepEqual(of('gate'), [[20, 4], [85, 10], [180, 30], [225, 45], [250, 35], [305, 125], [362, 500], [385, 750], [385, 200]])
  assert.deepEqual(of('break'), [[170, 12], [350, 150], [410, 360]], "each of its blockers fell to its shots, the tree's rope last")
  assert.deepEqual(cues.filter((cue) => cue.kind === 'turn').map((cue) => [cue.s, cue.tick]), [[turn.at, pilots.turned.turned]])
  // (1 + 4 + 10) × 3 × 2, + 35, × 2 × 3 × 2 at the turn, with nothing lost on the way out
  assert.equal(((1 + 4 + 10) * 3 * 2 + 35) * 2 * 3 * 2, 1500)
  assert.equal(pilots.turned.count, 1500)
  const losses = cues.filter((cue) => cue.kind === 'loss')
  assert.ok(losses.length > 0 && losses.every((cue) => cue.tick > pilots.turned.turned))
  // + 200 on the way back, less the captain's strikes and what the horde took of so long a column
  assert.equal(1500 + 200 - losses.reduce((sum, cue) => sum + cue.amount, 0), 1630)
  assert.deepEqual([pilots.heading, pilots.centre], [-1, turn.to])
  assert.deepEqual(result, { finished: true, count: 1630, stars: 2, ticks: result.ticks, progress: 1 })
  assert.ok(Math.abs(result.ticks - 3600) <= 2, `${result.ticks} ticks`)
})

await test('at its best it reaches critical mass: every gate that adds first, and two doublings left for the way back', () => {
  const [second, critical] = play.stars
  // Left for the +4, right of the first wall for the +10, left for the barricade and the tripling behind it,
  // round the swinging doubling, right for the +35 and the doubling of the second pair, the middle for the
  // rope and its tripling, left for the +200; and back by the right for the last doubling, then onto the
  // swinging one where it stands
  const route = (heading: 1 | -1, s: number, world: World): number => {
    if (heading === 1) return s < 22 ? -2 : s < 112 ? 2 : s < 181 ? -2.6 : s < 200 ? 0 : s < 236 ? 3.9 : s < 306 ? 2 : s < 366 ? 0.6 : -2
    return s > 240 ? 2 : world.gates[7].x
  }
  // Played here a tick at a time, so that what each strike took is heard before the log runs on past it
  const run = createRun(level, { seed: 1 })
  const cuesTaken: number[] = []
  let heard = 0
  while (!run.result) {
    run.advance(tickLength, { steer: route(run.world.heading, run.world.centre.s, run.world) / (play.strip.width / 2), pace: 0 })
    heard = run.cues.read(heard, (kind, _s, _x, amount) => void (kind === 'strike' ? cuesTaken.push(amount) : 0))
  }
  const best = { run, cuesTaken }
  // (1 + 4 + 10) × 3 + 35, × 2: 160; less the rope's 35, × 3, less its squad's 2, + 200: 573 at the turn
  const atTurn = ((((1 + 4 + 10) * 3 + 35) * 2 - 35) * 3 - 2) + 200
  assert.equal(atTurn, 573)
  // Back × 2 × 2, less what the captain's strikes took on the way, which the doublings after them doubled
  const strikes = best.cuesTaken
  assert.ok(strikes.length >= 2 && strikes.every((amount) => amount > 0), `the strikes took ${strikes.join(', ')}`)
  assert.deepEqual(best.run.result, { finished: true, count: 2128, stars: 3, ticks: best.run.result?.ticks, progress: 1 })
  assert.ok(2128 < atTurn * 2 * 2)
  assert.ok(2128 >= critical && 1630 < critical && 1630 >= second, 'which taking them as they come does not')
  // Every gate but the lesser of the first two, the two losses, and the small gain beside the barricade
  assert.deepEqual(best.run.world.gates.map((gate) => gate.taken), [true, false, true, true, false, true, false, true, false, true, true, true, true, true, true])
})

await test('it can be lost: by a mass that is not steered, and by one too small for the horde', () => {
  // Down the middle line, the first thing met is the gate that takes three
  const unsteered = playThrough(level, { seed: 1, pilot: false })
  assert.deepEqual([unsteered.finished, unsteered.count, unsteered.ticks], [false, 0, 840])
  // The lesser of the first pair is no help: 1 + 2 − 3
  const poor = steered((_heading, s) => (s < 22 ? 2 : 0))
  assert.equal(poor.result?.finished, false)
  assert.ok(Math.abs((poor.result?.progress ?? 0) - 140 / 600) < 1e-3)
  // Kept to the right all the way, the mass takes what stands open there and turns with under two hundred,
  // which the horde runs down on the way back
  const lost = right()
  assert.equal(lost.result?.finished, false)
  assert.ok(lost.world.heading === -1 && (lost.result?.progress ?? 0) > 0.85, `it was lost ${Math.round((lost.result?.progress ?? 0) * 100)}% along`)
  assert.ok(standing(lost.world)[horde] > 4000)
})

await test('a gate behind a blocker gives nothing while the blocker stands, and a gate left on the way out is still there on the way back', () => {
  assert.deepEqual((play.blockers ?? []).map((blocker) => [blocker.count, blocker.skin ?? 'plain', blocker.frees]), [
    [12, 'plain', { gates: [5] }],
    [150, 'rope', { gates: [12], bodies: [4] }],
    [360, 'rope', { setPieces: [0] }],
  ])
  const fresh = createRun(level, { seed: 1 })
  assert.deepEqual(fresh.world.gates.flatMap((gate, place) => (gate.sealed ? [place] : [])), [5, 12])
  // The run kept to the right passes the barricade by and wears the rope down without breaking it: both gates
  // are still sealed at its end, though it passed the rope's on the way back as well. The tree's rope, across the
  // road from it, it wears down by less
  const kept = right()
  assert.deepEqual(kept.world.gates.flatMap((gate, place) => (gate.sealed ? [place] : [])), [5, 12])
  assert.deepEqual(kept.world.blockers.map((blocker) => [blocker.broken, blocker.count < 150]), [[false, true], [false, true], [false, false]])
  // The pilot's run takes the doubling of the last two gates on the way out, and the +200 beside it on the way back
  const last = pilots.cues.filter((cue) => cue.kind === 'gate' && cue.s === 385).map((cue) => [Math.sign(cue.x), cue.amount, cue.tick < pilots.turned.turned ? 'out' : 'back'])
  assert.deepEqual(last, [[1, 750, 'out'], [-1, 200, 'back']])
  assert.deepEqual([pilots.gates[13], pilots.gates[14]], [true, true])
})

await test('its pairs stand one each side of a wall, one gate swings, and the squad behind the rope stands until the rope breaks', () => {
  const pairs = new Map<number, number[]>()
  play.gates.forEach((gate, place) => {
    if (gate.ways?.pair !== undefined) pairs.set(gate.ways.pair, [...(pairs.get(gate.ways.pair) ?? []), place])
  })
  assert.deepEqual([...pairs.values()], [[2, 3], [10, 11]])
  for (const [a, b] of pairs.values()) {
    const wall = play.strip.walls.find((one) => one.s[0] < play.gates[a].s && one.s[1] > play.gates[a].s)
    assert.ok(wall && play.gates[a].s === play.gates[b].s && play.gates[a].x < wall.x && play.gates[b].x > wall.x)
  }
  assert.deepEqual(play.gates.flatMap((gate, place) => (gate.ways?.moves ? [place] : [])), [7])

  // The squad of 120 stands behind the rope until the mass's shots break it, and then advances
  const { roped, after } = pilots
  assert.equal(groups[squad].held, true)
  assert.deepEqual(roped.squad, [120, 372])
  assert.ok(roped.centre < 350, 'the rope fell to the shots before the mass reached it')
  assert.ok(after.squad[1] < 372 - 0.5 || after.squad[0] < 120, 'and its squad came on, into them')
})

await test("its captain stands before the horde at the valley's head, and once the mass has turned his strikes reach the road, each warned", () => {
  const [captain] = play.bosses ?? []
  assert.deepEqual([captain.s, captain.x, captain.health, captain.attacks.map((attack) => attack.kind)], [436, 0, 400, ['impact']])
  assert.ok(captain.s > turn.at + 30 && captain.s < groups[horde].s, 'past the turn and before the horde, out of reach of a mass at the turn')
  const warns = pilots.cues.filter((cue) => cue.kind === 'warn')
  const strikes = pilots.cues.filter((cue) => cue.kind === 'strike')
  assert.ok(strikes.length >= 2 && strikes.length === warns.length, `${warns.length} warned, ${strikes.length} struck`)
  for (const [at, strike] of strikes.entries()) {
    const warned = warns[at]
    assert.ok(warned.tick > pilots.turned.turned, 'only once the mass has turned')
    assert.ok((strike.tick - warned.tick) * tickLength >= 1.5 - 1e-9, `warned for ${strike.tick - warned.tick} ticks`)
    assert.deepEqual([strike.s, strike.x], [warned.s, warned.x])
    assert.ok(strike.s > turn.to && strike.s < turn.at && Math.abs(strike.x) <= play.strip.width / 2, `on the road, at ${strike.s}`)
    assert.ok(strike.amount > 0, 'a mass that fills the road loses some of itself to each')
  }
  // The shots that reached him on the way out wore him down, and he still stands
  assert.ok(pilots.captain > 0 && pilots.captain < 400, `${pilots.captain} of his 400 left`)
})

// A pilot's run on a seed, a tick at a time: its result, and how many of the horde the tree's fall took
function felled(seed: number, played = level): { result: Result; crushed: number } {
  const run = createRun(played, { seed, pilot: true })
  let crushed = 0
  let fallen = (played.play.setPieces ?? []).length === 0
  while (!run.result) {
    const before = fallen ? 0 : standing(run.world)[horde]
    run.advance(tickLength, { steer: 0, pace: 0 })
    if (!fallen && run.world.setPieces[0].stage === 'done') {
      fallen = true
      crushed = before - standing(run.world)[horde]
    }
  }
  return { result: run.result, crushed }
}

await test('on at least three of the five seeds the pilot fells the tree onto the horde, and without the tree and its rope it ends lower', (t) => {
  const pieces = play.setPieces ?? []
  assert.deepEqual(pieces.map((piece) => [piece.kind, piece.id]), [['fall', 'tree']])
  const seeds = [1, 2, 3, 4, 5].map((seed) => felled(seed))
  t.diagnostic(`the tree's fall took of the horde, by seed: ${seeds.map((one) => one.crushed).join(', ')}; the pilot's counts ${seeds.map((one) => one.result.count).join(', ')}`)
  // It falls behind the mass, onto the front of the horde as it comes down the road, and on the mass itself not at all
  assert.ok(seeds.filter((one) => one.crushed >= 500).length >= 3)
  assert.equal(pilots.crushed, seeds[0].crushed)
  assert.ok(pilots.fell > pilots.turned.turned)
  assert.deepEqual(pilots.cues.filter((cue) => cue.kind === 'loss' && cue.tick === pilots.fell), [], 'the fall took nothing of the mass')

  const bare = { ...level, play: { ...play, setPieces: [], blockers: (play.blockers ?? []).slice(0, 2) } }
  const without = felled(1, bare)
  t.diagnostic(`without the tree and its rope, seed 1: ${line('the pilot', without.result)}`)
  assert.ok(!without.result.finished || without.result.count < pilots.result.count, `${without.result.count} without, ${pilots.result.count} with`)
})

// Every typed array made and every entry put in a WeakMap while some work runs, counted, as the core's own test
// of a run counts them. What a phase or a kind keeps of a world is one or the other
const arrays = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array'] as const

function made(work: () => void): { arrays: number; kept: number } {
  const count = { arrays: 0, kept: 0 }
  const own = arrays.map((name) => globalThis[name])
  const set: unknown = Reflect.get(WeakMap.prototype, 'set')
  arrays.forEach((name, place) => {
    const counted = new Proxy(own[place], {
      construct(target, given: unknown[]) {
        count.arrays += 1
        return Reflect.construct(target, given)
      },
    })
    Reflect.set(globalThis, name, counted)
  })
  function counting(this: WeakMap<WeakKey, unknown>, key: WeakKey, value: unknown): WeakMap<WeakKey, unknown> {
    count.kept += 1
    if (typeof set === 'function') Reflect.apply(set, this, [key, value])
    return this
  }
  Reflect.set(WeakMap.prototype, 'set', counting)
  try {
    work()
  } finally {
    arrays.forEach((name, place) => Reflect.set(globalThis, name, own[place]))
    Reflect.set(WeakMap.prototype, 'set', set)
  }
  return count
}

await test("the first tick of a pilot's run makes nothing that a phase or a kind keeps of its world", () => {
  const runs: Run[] = []
  const making = made(() => void runs.push(createRun(level, { seed: 1, pilot: true })))
  // The bosses' states among what is made as the run is made
  assert.ok(making.arrays > 0 && making.kept >= 5, `${making.arrays} arrays and ${making.kept} kept as the run is made`)
  const run = runs[0]
  assert.deepEqual(made(() => void run.advance(tickLength, { steer: 0, pace: 0 })), { arrays: 0, kept: 0 })
  assert.equal(run.tick, 1)
  assert.ok(run.world.boss && run.world.setPieces[0].stage === 'armed')
})

await test('it is placed on all three axes: a size of 100 m, a date a thousand years ago, and a second to the second', () => {
  assert.deepEqual(level.place, { size: 100, date: -1000, clock: 1 })
})
