import assert from 'node:assert/strict'
import test from 'node:test'
import { createFlashRule, flashNumbers } from './flash.ts'
import type { FlashAsk, FlashRule } from './flash.ts'

const second = flashNumbers.ticksASecond

// A run of numbers from a seed, each from 0 up to 1, so that a failing run can be played again
function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

// Plays a rule through some ticks, asking it at each tick what the run of cues asks there, and reads what it
// allows at every tick as a frame on the tick would draw it. It gives the ticks at which what is allowed rose,
// each of which is a flash: between them it only falls, so the picture grows brighter at no other instant
function play(rule: FlashRule, ticks: number, asks: (tick: number) => readonly FlashAsk[]): { rises: number[]; levels: number[] } {
  const rises: number[] = []
  const levels: number[] = []
  let last = 0
  for (let tick = 0; tick < ticks; tick++) {
    // What was allowed at this instant before the asks, which only ever falls from one tick to the next
    const before = rule.at(tick, 0)
    assert.ok(before <= last, `tick ${tick} allows ${before} with nothing asked, after ${last}`)
    for (const ask of asks(tick)) rule.ask(ask, tick)
    const level = rule.at(tick, 0)
    assert.ok(level >= 0 && level <= 1, `tick ${tick} allows ${level}`)
    if (level > before) rises.push(tick)
    levels.push(level)
    last = level
  }
  return { rises, levels }
}

// The most of some ticks that fall in any one second: any sixty ticks in a row, wherever they begin
function mostInASecond(ticks: readonly number[]): number {
  let most = 0
  for (let first = 0; first < ticks.length; first++) {
    let inside = 0
    for (let each = first; each < ticks.length && ticks[each] - ticks[first] < second; each++) inside++
    if (inside > most) most = inside
  }
  return most
}

const short: FlashAsk = { seconds: 0.1, strength: 1 }

await test('the rule lets three flashes through in a second, and dims a flash of the whole picture by half', () => {
  assert.deepEqual(flashNumbers, { ticksASecond: 60, aSecond: 3, dim: 0.5 })
})

await test('a flash asked for is allowed whole as it begins, and fades evenly to nothing over its length', () => {
  const rule = createFlashRule(false)
  assert.equal(rule.at(0, 0), 0)
  rule.ask({ seconds: 0.5, strength: 0.8 }, 10)
  assert.equal(rule.at(9, 0.99), 0)
  assert.equal(rule.at(10, 0), 0.8)
  assert.ok(Math.abs(rule.at(25, 0) - 0.4) < 1e-12)
  assert.ok(Math.abs(rule.at(24, 0.5) - 0.8 * (1 - 14.5 / 30)) < 1e-12)
  assert.equal(rule.at(40, 0), 0)
  assert.equal(rule.at(1000, 0), 0)
  assert.equal(rule.most, 1)
})

await test('a cue that asks at every tick flashes three times a second, and no more', () => {
  const rule = createFlashRule(false)
  const { rises } = play(rule, second * 10, () => [short])
  assert.deepEqual(rises.slice(0, 4), [0, 20, 40, 60])
  assert.equal(rises.length, 30)
  assert.equal(mostInASecond(rises), 3)
  assert.equal(rule.most, 3)
})

await test('no run of cues can flash faster than three a second', () => {
  // Every kind of run a level could make: asks at every tick, in bursts, at a steady beat just under and just
  // over the rule's own, long flashes under short ones, strong under weak, whole-picture ones among them
  const asks = [short, { seconds: 0.02, strength: 1 }, { seconds: 2, strength: 0.3 }, { seconds: 0.4, strength: 0.6, full: true }, { seconds: 1, strength: 1, full: true }, { seconds: 0.25, strength: 0.05 }] as const
  for (let seed = 1; seed <= 200; seed++) {
    const next = random(seed)
    const rule = createFlashRule(false)
    // How thick the asks come in this run, and the beat of its bursts
    const share = [1, 0.5, 0.1, 0.02][seed % 4]
    const beat = 1 + Math.floor(next() * 40)
    const { rises } = play(rule, second * 20, (tick) => {
      const here: FlashAsk[] = []
      if (next() < share) here.push(asks[Math.floor(next() * asks.length)])
      if (tick % beat === 0) for (let burst = 0; burst < 1 + Math.floor(next() * 5); burst++) here.push(asks[Math.floor(next() * asks.length)])
      return here
    })
    assert.ok(mostInASecond(rises) <= flashNumbers.aSecond, `seed ${seed}: ${mostInASecond(rises)} flashes in one second, at ticks ${rises.slice(0, 12).join(', ')}`)
    for (let each = 1; each < rises.length; each++) assert.ok(rises[each] - rises[each - 1] >= second / flashNumbers.aSecond, `seed ${seed}: flashes at ticks ${rises[each - 1]} and ${rises[each]}`)
    // What the rule says it let through is what was seen
    assert.equal(rule.most, mostInASecond(rises), `seed ${seed}`)
    assert.ok(rule.most <= flashNumbers.aSecond, `seed ${seed}`)
  }
})

await test('a steady beat is let through whole at three a second, and thinned past it', () => {
  for (const [every, seen] of [[30, 2], [20, 3], [19, 2], [10, 3], [7, 3], [1, 3]] as const) {
    const rule = createFlashRule(false)
    const { rises } = play(rule, second * 5, (tick) => (tick % every === 0 ? [short] : []))
    assert.equal(mostInASecond(rises), seen, `a flash asked every ${every} ticks`)
    assert.equal(rule.most, seen, `a flash asked every ${every} ticks`)
  }
})

await test('a flash of the whole picture is dimmed', () => {
  for (const strength of [1, 0.6, 0.2]) {
    const [whole, part] = [createFlashRule(false), createFlashRule(false)]
    whole.ask({ seconds: 0.5, strength, full: true }, 0)
    part.ask({ seconds: 0.5, strength }, 0)
    assert.equal(part.at(0, 0), strength)
    assert.equal(whole.at(0, 0), strength * flashNumbers.dim)
    for (let tick = 0; tick < 30; tick++) assert.ok(whole.at(tick, 0.5) < part.at(tick, 0.5), `tick ${tick}`)
  }
  // However strong it is asked for, it is never allowed past the dimmed whole
  const rule = createFlashRule(false)
  const { levels } = play(rule, second * 4, (tick) => (tick % 5 === 0 ? [{ seconds: 3, strength: 50, full: true }] : []))
  assert.equal(Math.max(...levels), flashNumbers.dim)
})

await test('a flash asked for at more than full strength is let through at full strength, and one of no strength or no length is dropped', () => {
  const rule = createFlashRule(false)
  for (const none of [{ seconds: 0, strength: 1 }, { seconds: -1, strength: 1 }, { seconds: 1, strength: 0 }, { seconds: 1, strength: -3 }, { seconds: NaN, strength: 1 }, { seconds: 1, strength: NaN }]) rule.ask(none, 0)
  assert.equal(rule.at(0, 0), 0)
  assert.equal(rule.most, 0)
  rule.ask({ seconds: 1, strength: 7 }, 0)
  assert.equal(rule.at(0, 0), 1)
  assert.equal(rule.most, 1)
})

await test('a flash that would not show over the one still fading is dropped, and does not hold back the next', () => {
  const rule = createFlashRule(false)
  rule.ask({ seconds: 2, strength: 1 }, 0)
  // Weaker than what is still allowed at tick 30, which is three quarters
  rule.ask({ seconds: 0.5, strength: 0.5 }, 30)
  assert.ok(Math.abs(rule.at(30, 0) - 0.75) < 1e-12)
  assert.equal(rule.most, 1)
  // A stronger one a tick later is let through, which it would not be had the weak one counted
  rule.ask({ seconds: 0.5, strength: 0.9 }, 31)
  assert.equal(rule.at(31, 0), 0.9)
  assert.equal(rule.most, 2)
})

await test('nothing passes where motion is stilled', () => {
  const rule = createFlashRule(true)
  const { rises, levels } = play(rule, second * 10, (tick) => [short, { seconds: 2, strength: 1, full: tick % 2 === 0 }])
  assert.deepEqual(rises, [])
  assert.ok(levels.every((level) => level === 0))
  assert.equal(rule.at(3, 0.5), 0)
  assert.equal(rule.most, 0)
})

await test('one rule keeps nothing of another', () => {
  const [one, other] = [createFlashRule(false), createFlashRule(false)]
  one.ask(short, 0)
  other.ask(short, 5)
  assert.equal(one.most, 1)
  assert.equal(other.most, 1)
  assert.equal(other.at(5, 0), 1)
})
