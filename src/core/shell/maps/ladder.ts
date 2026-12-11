import type { Canvas2D } from '../../canvas/tile.ts'
import type { LadderLayout } from '../../game/maps/map.ts'
import { tickLength } from '../../rules/clock.ts'
import { angleAfter, drawnAs, turnsASecond } from '../../scale/scale.ts'

// One ladder drawn on a 2D canvas, through the canvas kit's own context, for the map and for the change of gear
// alike. Only the powers of ten in view are drawn, so a ladder costs the same however long it is.
//
// A ladder with hands runs at the clock of its focus: the hand at the focus turns once a second, each power up
// ten times slower and each power down ten times faster. A hand's rate follows the focus as the focus moves, so
// each hand keeps how far it has turned, and is moved on from there by its rate now: a rate times the clock would
// swing every hand round at the least move of the focus. A hand too fast to follow is a solid ring, and keeps
// nothing.
//
// It writes data-focus and data-hand for a ladder with hands, and for no other: the focus as a power of ten, and
// for each hand in view its power, its turns a second, how it is drawn and how many turns it has made, a mark's
// with the mark's id after them. They are written as the focus moves and as the clock comes to a hold, never in
// every frame

// What a ladder keeps from one frame to the next, by its journey: the clock it was last drawn at, how far each
// hand has turned, at every whole power from its foot and at every mark, and what was last written of it
interface Kept {
  tick: number
  readonly powers: Float64Array
  readonly marks: Float64Array
  focus: number
  span: number
  held: boolean
}

const kept = new Map<string, Kept>()

// How large a hand is drawn, as a share of a power's height, and the most, in pixels
const handShare = 0.3
const handMost = 22
// A mark's own hand, as a share of a power's
const markShare = 0.6

const rail = 'rgba(255, 255, 255, 0.5)'
const faint = 'rgba(255, 255, 255, 0.28)'
const bright = '#ffffff'
const homeColour = '#ffd54a'

const round = (value: number, places: number): number => Math.round(value * 10 ** places) / 10 ** places

// Where a power of ten stands down the view, in pixels from its top
const placeOf = (power: number, focus: number, perPower: number, middle: number): number => middle - (power - focus) * perPower

// One hand at a place: a solid ring, a face with its hand at the angle it has turned to, or the same drawn faint
// where it stands still
function hand(context: Canvas2D, x: number, y: number, radius: number, drawn: 'ring' | 'turning' | 'still', turned: number): void {
  context.beginPath()
  if (drawn === 'ring') {
    context.arc(x, y, radius * 0.72, 0, 2 * Math.PI)
    context.lineWidth = radius * 0.56
    context.strokeStyle = rail
    context.stroke()
    return
  }
  context.arc(x, y, radius, 0, 2 * Math.PI)
  context.fillStyle = '#05060a'
  context.fill()
  context.lineWidth = 1.5
  context.strokeStyle = drawn === 'still' ? faint : rail
  context.stroke()
  // A hand points up before it has turned, and turns the way a clock's does
  const angle = (turned - Math.floor(turned)) * 2 * Math.PI
  context.beginPath()
  context.moveTo(x, y)
  context.lineTo(x + Math.sin(angle) * radius * 0.86, y - Math.cos(angle) * radius * 0.86)
  context.lineWidth = 2
  context.strokeStyle = drawn === 'still' ? faint : bright
  context.stroke()
}

// The context draws in pixels, from the view's top, about the view's middle across: whoever calls sets it so.
// focus is the power of ten at the middle of the view, and tick the clock in play, which may stand between two
// ticks
export const drawLadder: (context: Canvas2D, ladder: LadderLayout, focus: number, tick: number, set: (name: string, value: string | number) => void) => void = (context, ladder, focus, tick, set) => {
  const { x, side, perPower, span, foot, top } = ladder
  const lowest = Math.ceil(foot)
  let state = kept.get(ladder.journey)
  if (!state || state.powers.length !== Math.floor(top) - lowest + 1 || state.marks.length !== ladder.marks.length) {
    // The hands are taken as turning since the clock began, so that a hold shows the same turn on every load
    state = { tick: 0, powers: new Float64Array(Math.max(0, Math.floor(top) - lowest + 1)), marks: new Float64Array(ladder.marks.length), focus: NaN, span: 0, held: false }
    kept.set(ladder.journey, state)
  }
  // A clock that has gone back is another clock: the hands go on from where they stand
  const seconds = Math.max(0, tick - state.tick) * tickLength
  state.tick = tick
  const clock = 10 ** focus

  // Every hand slow enough to follow is moved on, in view or not, so that one that comes into view has kept its
  // place
  if (ladder.hands && seconds > 0) {
    for (let place = 0; place < state.powers.length; place++) {
      const period = 10 ** (lowest + place)
      if (drawnAs(turnsASecond(period, clock)) !== 'ring') state.powers[place] += angleAfter(period, clock, seconds)
    }
    for (let place = 0; place < state.marks.length; place++) {
      const period = 10 ** ladder.marks[place].at
      if (drawnAs(turnsASecond(period, clock)) !== 'ring') state.marks[place] += angleAfter(period, clock, seconds)
    }
  }

  const middle = span / 2
  const radius = Math.min(perPower * handShare, handMost)
  // The powers in view, with room for a hand that stands half past an edge
  const reach = (middle + radius) / perPower
  const first = Math.max(lowest, Math.ceil(focus - reach))
  const last = Math.min(Math.floor(top), Math.floor(focus + reach))

  // The rail, from its foot to its top, as much of it as the view holds
  const railTop = Math.max(0, placeOf(top, focus, perPower, middle))
  const railFoot = Math.min(span, placeOf(foot, focus, perPower, middle))
  if (railFoot > railTop) {
    context.beginPath()
    context.moveTo(x, railTop)
    context.lineTo(x, railFoot)
    context.lineWidth = 2
    context.strokeStyle = rail
    context.stroke()
  }

  // A stretch runs beside the rail, on the side away from the names. An end that is not drawn leaves it open: it
  // fades out a power and a half from the end that is
  for (let place = 0; place < ladder.stretches.length; place++) {
    const stretch = ladder.stretches[place]
    const known = stretch.from ?? stretch.to
    if (known === null) continue
    const from = placeOf(stretch.from ?? known - 1.5, focus, perPower, middle)
    const to = placeOf(stretch.to ?? known + 1.5, focus, perPower, middle)
    if (Math.min(from, to) > span || Math.max(from, to) < 0) continue
    const beside = x - side * (radius + 7)
    context.beginPath()
    context.moveTo(beside, from)
    context.lineTo(beside, to)
    context.lineWidth = 3
    context.strokeStyle = homeColour
    context.globalAlpha = 0.6
    context.stroke()
    context.globalAlpha = 1
    context.fillStyle = homeColour
    if (stretch.from !== null) context.fillRect(beside - 4, from - 1, 8, 2)
    if (stretch.to !== null) context.fillRect(beside - 4, to - 1, 8, 2)
  }

  // Each power of ten in view: its line across the rail, and its hand
  for (let power = first; power <= last; power++) {
    const y = placeOf(power, focus, perPower, middle)
    context.fillStyle = power === Math.round(ladder.home) ? homeColour : rail
    context.fillRect(x - radius - 5, y - 1, 2 * radius + 10, 2)
    if (ladder.hands) hand(context, x, y, radius, drawnAs(turnsASecond(10 ** power, clock)), state.powers[power - lowest])
  }

  // Each mark in view stands out from the rail on the names' side, with a hand of its own
  for (let place = 0; place < ladder.marks.length; place++) {
    const at = ladder.marks[place].at
    const y = placeOf(at, focus, perPower, middle)
    if (y < -radius || y > span + radius) continue
    const out = x + side * (radius + 8 + radius * markShare)
    context.fillStyle = faint
    context.fillRect(Math.min(x, out), y - 0.5, Math.abs(out - x), 1)
    if (ladder.hands) hand(context, out, y, radius * markShare, drawnAs(turnsASecond(10 ** at, clock)), state.marks[place])
    else {
      context.beginPath()
      context.arc(out, y, 3, 0, 2 * Math.PI)
      context.fillStyle = bright
      context.fill()
    }
  }

  // Each level in view stands on the rail: solid where there is anything to play in it, and hollow where not
  for (let place = 0; place < ladder.levels.length; place++) {
    const level = ladder.levels[place]
    const y = placeOf(level.at, focus, perPower, middle)
    if (y < -8 || y > span + 8) continue
    context.beginPath()
    context.moveTo(x, y - 7)
    context.lineTo(x + 7, y)
    context.lineTo(x, y + 7)
    context.lineTo(x - 7, y)
    context.closePath()
    context.fillStyle = level.built ? bright : '#05060a'
    context.fill()
    context.lineWidth = 2
    context.strokeStyle = bright
    context.stroke()
  }

  if (!ladder.hands) return
  // The read-out, as the focus or the view changes and once as the clock comes to a hold
  const holding = seconds === 0
  if (state.focus === focus && state.span === span && (!holding || state.held)) return
  state.focus = focus
  state.span = span
  state.held = holding
  const inView = (span / 2) / perPower
  const hands: (readonly [number, number, string, number | null] | readonly [number, number, string, number | null, string])[] = []
  for (let power = Math.max(lowest, Math.ceil(focus - inView)); power <= Math.min(Math.floor(top), Math.floor(focus + inView)); power++) {
    const rate = turnsASecond(10 ** power, clock)
    const drawn = drawnAs(rate)
    hands.push([power, Number(rate.toPrecision(4)), drawn, drawn === 'ring' ? null : round(state.powers[power - lowest], 3)])
  }
  for (let place = 0; place < ladder.marks.length; place++) {
    const mark = ladder.marks[place]
    if (Math.abs(mark.at - focus) > inView) continue
    const rate = turnsASecond(10 ** mark.at, clock)
    const drawn = drawnAs(rate)
    hands.push([round(mark.at, 3), Number(rate.toPrecision(4)), drawn, drawn === 'ring' ? null : round(state.marks[place], 3), mark.id])
  }
  set('focus', round(focus, 4))
  set('hand', JSON.stringify(hands))
}
