// Adapted from Blue Sunset Environments: the clock's steps, the trail and its burn, and the guide that never rests, in scripts/experiments.mjs.

import { hash } from './hash.ts'
import { nearest } from './repeat.ts'
import type { Canvas2D } from './tile.ts'

// The loop's arithmetic: the steps of a tile's clock, how a turning rate and a drift are kept to whole numbers
// a loop, and how a trail fades out inside it, so that a tile's last step runs on into its first. A tile is
// drawn for the tick it is handed and never for a count of its own, so that the picture at a tick is the same
// however it was reached

// A loop's length in ticks, where a tile asks for none
export const ticks = 256

// A tile is drawn every two ticks: thirty times a second
export const stepTicks = 2

// The side of the square every technique draws in, whatever the canvas's own size: the canvas is scaled to it,
// so that a tile drawn 256 across is the picture of one drawn 1,024 across and a baked loop shows what a live
// tile does
export const reference = 1024

// A remainder from 0 up to a size, whatever the sign of what it divides
const wrap = (value: number, size: number): number => ((value % size) + size) % size

// The tick a tile is drawn for at a tick of the game: the last even tick at or before it, taken round the loop.
// A look's second moving tile is drawn a tick behind its first, so that the two are drawn on alternate ticks and
// no frame draws both
export function tileTick(tick: number, loop: number, slot: 0 | 1 = 0): number {
  const behind = tick - slot
  return wrap(behind - wrap(behind, stepTicks), loop)
}

// How many steps take a tile from the tick it was last drawn for to another, each drawn in order: a whole loop
// where it has not been drawn, so that a trail it leaves has faded in before the first picture is shown, and
// none where the tick is the same
export function stepsTo(from: number, to: number, loop: number): number {
  if (from < 0) return loop / stepTicks
  return wrap(to - from, loop) / stepTicks
}

// How far round its loop a tick is, from 0 up to 1
export function phase(tick: number, loop: number): number {
  return wrap(tick, loop) / loop
}

// An angle, in radians, that turns a whole number of times a loop: at a tick and a loop later it is the same
export function turned(tick: number, loop: number, turns: number, start = 0): number {
  return 2 * Math.PI * (turns * phase(tick, loop) + start)
}

// A rate made whole, by the nearer whole number: a turn or a drift a loop, so that the loop meets itself. One
// that would round to none keeps its least, where a thing must move
export function whole(rate: number, least = 0): number {
  const rounded = Math.round(rate)
  if (Math.abs(rounded) >= least) return rounded
  return rate < 0 ? -least : least
}

// A baked loop is this many frames, played by blending each with the next
export const frames = 64

// The ticks between a baked loop's frames: four in a loop of 256, eight in one of 512, sixteen in one of 1,024
export function frameTicks(loop: number): number {
  return loop / frames
}

// The frames a baked loop blends at an instant, a tick and how far past it, and the share of the second. out
// holds three: the first frame, the second, and the share
export function frameAt(tick: number, alpha: number, loop: number, out: Float64Array): void {
  const at = wrap(tick + alpha, loop) / frameTicks(loop)
  const first = Math.floor(at)
  out[0] = first % frames
  out[1] = (first + 1) % frames
  out[2] = at - first
}

// The state of a drawing outlasts a step, so a step that set a shadow, a share of solid or a way of laying
// puts them back before the next step's fill of the whole tile, which would otherwise be drawn with them
export function plain(context: Canvas2D): void {
  context.shadowBlur = 0
  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
}

// Lays a tile's ground for a step that draws it whole again: its colour, or clear where it has none. In the
// reference square
export function ground(context: Canvas2D, under: string | undefined): void {
  plain(context)
  if (under === undefined) {
    context.clearRect(0, 0, reference, reference)
    return
  }
  context.fillStyle = under
  context.fillRect(0, 0, reference, reference)
}

// Fades a trail by a share of its light, so that what was drawn before falls behind what is drawn now. On a tile
// with a ground the light fades toward black: a fill's share rounds to none on a faint level, which would keep
// it, so black is laid under the drawing to make it solid and a near white burned over it then takes a level
// off every colour, and every trail fades all the way. The ground is then laid back by keeping the lighter of
// it and the drawing, which restores what the fade took below it. On a clear tile the light is erased toward
// clear instead. In the reference square
export function fade(context: Canvas2D, share: number, under: string | undefined): void {
  plain(context)
  if (under === undefined) {
    context.globalCompositeOperation = 'destination-out'
    context.fillStyle = `rgba(0, 0, 0, ${share})`
    context.fillRect(0, 0, reference, reference)
    context.globalCompositeOperation = 'source-over'
    return
  }
  context.fillStyle = `rgba(0, 0, 0, ${share})`
  context.fillRect(0, 0, reference, reference)
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = '#000000'
  context.fillRect(0, 0, reference, reference)
  context.globalCompositeOperation = 'color-burn'
  context.fillStyle = 'rgb(254, 254, 254)'
  context.fillRect(0, 0, reference, reference)
  context.globalCompositeOperation = 'lighten'
  context.fillStyle = under
  context.fillRect(0, 0, reference, reference)
  context.globalCompositeOperation = 'source-over'
}

// A guide that never rests, along one axis of a tile that repeats: a curve through stops, each at a place by a
// hash, passed through without slowing so that one move runs straight into the next, and each reached the
// nearer way, through an edge or not. at counts stops: the curve stands on stop k at k, and since the stops come
// round after count of them, a guide whose at goes up by count a loop meets itself. The place is taken round
// the size
export function guide(at: number, count: number, key: number, size: number): number {
  const k = Math.floor(at)
  const t = at - k
  const here = stopOf(k, count, key, size)
  const following = stopOf(k + 1, count, key, size)
  const back = nearest(here, stopOf(k - 1, count, key, size), size)
  const next = nearest(here, following, size)
  const after = next + nearest(following, stopOf(k + 2, count, key, size), size)
  // A uniform Catmull-Rom curve from stop k to stop k + 1, shaped by the stops either side, with stop k at nought
  const t2 = t * t
  const t3 = t2 * t
  const place = here + 0.5 * ((next - back) * t + (2 * back + 4 * next - after) * t2 + (after - back - 3 * next) * t3)
  return wrap(place, size)
}

// A guide's stop, by its number, the numbers coming round after count of them
function stopOf(n: number, count: number, key: number, size: number): number {
  return hash(wrap(n, count) + 1, key) * size
}
