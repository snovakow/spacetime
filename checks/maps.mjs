// The checks of the two kinds of map: a timeline with a lens and no end, and a pair of ladders tied by a rate,
// with hands that turn at the clock of the focus. Each prints a row of one table, which is saved beside the
// screenshots, under checks/shots/maps/.
//
//   node --experimental-strip-types checks/maps.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The
// parts are timeline, ladders, hands, moves, timing and site, all of them unless some are named. timing times
// the page, so it is run while nothing else is at work.
//
// The maps are on no page of the site yet, so every part but site draws a page of its own, made here outside src
// and taken down again. It makes the host for one of two games and goes to a map: the core's own small game,
// whose one idea is a ladder of clocks with hands, or a game made up here, with a timeline of one journey and a
// pair of ladders, sizes and times, tied by the speed of light. The same game is laid out here in Node, and what
// the page's read-out says is read against that.
//
//   node --experimental-strip-types checks/maps.mjs look
//
// saves a picture of each map, for eyes
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { fixtureGame } from '../src/core/game/fixture.ts'
import { maps } from '../src/core/game/registry.ts'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { drawnAs } from '../src/core/scale/scale.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['timeline', 'ladders', 'hands', 'moves', 'timing', 'site']
const parts = new Set(given.length > 0 ? given : all)
for (const part of parts) {
  if (part === 'look' || all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}, and look`)
  exit(2)
}
const shots = fileURLToPath(new URL('./shots/maps/', import.meta.url))
mkdirSync(shots, { recursive: true })

const rows = []
const values = {}
let failed = false
const row = (check, where, numbers, pass) => {
  if (pass === false) failed = true
  rows.push(`| ${check} | ${where} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

// ───── The page ─────

const pageFiles = {
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width" />\n    <link rel="icon" href="data:," />\n    <title>Two maps</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.tsx"></script>\n  </body>\n</html>\n',
  'game.ts': `import { defineGame, defineJourney, sayLength, saySpan, sayYears } from '../../../../src/core/index.ts'
import { fixtureLevel } from '../../../../src/core/rules/fixture.ts'

// A game made up for the maps: a journey of dates on a timeline, and journeys of sizes and of times on a pair of
// ladders. Its levels are the rules' own, under other ids, or have nothing to play
const date = (years: number): string => (Math.abs(years) < 1 ? 'Today' : years < 0 ? sayYears(years) + ' ago' : 'In ' + sayYears(years))
const year = 31557600

const long = defineJourney({
  id: 'long',
  name: 'Long',
  rules: [],
  along: 'date',
  span: { from: -13.8e9, to: null, home: 0 },
  levels: [
    { ...fixtureLevel, id: 'first-fire', name: 'First fire', place: { date: -13.6e9 } },
    { id: 'first-copy', name: 'First copy', place: { date: -4e9 } },
    { ...fixtureLevel, id: 'hearth', name: 'Hearth', place: { date: -4e5 } },
    { id: 'next-world', name: 'Next world', place: { date: 100 } },
  ],
  rungs: [
    { id: 'early', name: 'Early', from: -13.8e9, to: -13e9 },
    { id: 'broth', name: 'Broth', from: -4.5e9, to: -3.5e9 },
    { id: 'grip', name: 'Grip', from: -3e6, to: -1e4 },
    { id: 'after', name: 'After', from: 10, to: 100 },
    { id: 'last', name: 'The last', horizon: true },
  ],
  marks: [
    { id: 'sun', name: 'The Sun dies', at: 5e9, source: 'Made up' },
    { id: 'star', name: 'The last star', at: 1e14, source: 'Made up' },
    { id: 'hole', name: 'The last black hole', at: 1e100, source: 'Made up' },
    { id: 'unsourced', name: 'Never drawn', at: 1e50 },
  ],
})

const sizes = defineJourney({
  id: 'sizes',
  name: 'Sizes',
  rules: [],
  along: 'size',
  span: { from: 1e-18, to: 1e26, home: 1 },
  levels: [
    { ...fixtureLevel, id: 'grain', name: 'Grain', place: { size: 1e-10 } },
    { ...fixtureLevel, id: 'grove', name: 'Grove', place: { size: 30 } },
    { id: 'wheel', name: 'Wheel', place: { size: 1e21 } },
  ],
  rungs: [
    { id: 'least', name: 'Least', from: 1e-18, to: 1e-14 },
    { id: 'folk', name: 'Folk', from: 0.1, to: 1e3 },
    { id: 'most', name: 'Most', from: 1e23, to: 1e26 },
  ],
})

const times = defineJourney({
  id: 'times',
  name: 'Times',
  rules: [],
  along: 'clock',
  span: { from: 1e-27, to: 1e18, home: 1 },
  levelSpan: 60,
  levels: [
    { ...fixtureLevel, id: 'flash', name: 'Flash', place: { clock: 1e-12 } },
    { ...fixtureLevel, id: 'spell', name: 'Spell', place: { clock: 604800 } },
    { id: 'age', name: 'Age', place: { clock: 1e8 * year } },
  ],
  rungs: [
    { id: 'blink', name: 'Blink', from: 1e-4, to: 1e-1 },
    { id: 'beat', name: 'Beat', from: 1e-1, to: 1e2 },
    { id: 'deep', name: 'Deep', from: 1e13, to: 1e18 },
  ],
  marks: [
    { id: 'heart', name: 'A heartbeat', at: 1, source: 'Made up' },
    { id: 'life', name: 'A lifetime', at: 2.5e9, source: 'Made up' },
    { id: 'turn', name: 'A turn of the galaxy', at: 225e6 * year, source: 'Made up' },
    { id: 'all', name: 'All the time there has been', at: 13.8e9 * year, source: 'Made up' },
    { id: 'unsourced', name: 'Never drawn', at: 1e-13 },
  ],
  stretches: [{ name: "A body's own", from: 0.05, to: 2.5e9, toSource: 'Made up' }],
  hands: true,
})

export const madeUp = defineGame({
  id: 'made-up',
  title: 'Made up',
  axes: { size: { name: 'Size', format: sayLength }, date: { name: 'Date', format: date }, clock: { name: 'Clock', format: saySpan } },
  ideas: [
    { id: 'long', name: 'How long', journeys: ['long'], map: { kind: 'timeline', perScreen: 1e9, lens: { from: -1e7, to: 100, screens: 1 }, beyond: 'powers' } },
    { id: 'scale', name: 'How big, how fast', line: 'Tied by light', journeys: ['sizes', 'times'], map: { kind: 'ladders', ties: [{ name: 'Light', from: 'sizes', to: 'times', rate: 299792458 }] } },
  ],
  journeys: [long, sizes, times],
})
`,
  'page.tsx': `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { fixtureGame } from '../../../../src/core/game/fixture.ts'
import { Game } from '../../../../src/core/shell/Game.tsx'
import { createHost } from '../../../../src/core/shell/host.ts'
import '../../../../src/core/shell/shell.css'
import { madeUp } from './game.ts'

// The map the address asks for: small, the core's own small game's; or the made-up game's timeline or ladders
const show = new URLSearchParams(location.search).get('show') ?? 'small'
const host = createHost({ game: show === 'small' ? fixtureGame : madeUp, site: 'maps-check' })

// Every frame's work is timed here, past the first sixty, since the read-out times a run's frames alone
const frame = host.frame
const times: number[] = []
let passed = 0
;(host as { frame(seconds: number): boolean }).frame = (seconds) => {
  const began = performance.now()
  const drew = frame(seconds)
  if (drew && passed++ >= 60) times.push(performance.now() - began)
  return drew
}
Object.assign(window, {
  host,
  frames(again: boolean) {
    const read = { count: times.length, mean: times.reduce((sum, one) => sum + one, 0) / Math.max(1, times.length), worst: Math.max(0, ...times) }
    if (again) times.length = 0
    return read
  },
})

host.actions.toMap(show === 'small' ? 'fixture' : show === 'timeline' ? 'long' : 'scale')
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game host={host} />
  </StrictMode>,
)
`,
}
const pageFolder = `${shots}page/`
const pageAt = `${base}checks/shots/maps/page/index.html`
rmSync(pageFolder, { recursive: true, force: true })
mkdirSync(pageFolder, { recursive: true })
for (const [name, text] of Object.entries(pageFiles)) writeFileSync(`${pageFolder}${name}`, text)
const { madeUp } = await import(`${pageFolder}game.ts`)

// ───── The games, as Node lays them out ─────

const journeysOf = (made, idea) => idea.journeys.map((id) => made.journeys.find((journey) => journey.id === id))
const long = madeUp.ideas[0]
const scale = madeUp.ideas[1]
const small = fixtureGame.ideas[0]
const timelineAt = (at, span) => maps.timeline.layout(long.map, journeysOf(madeUp, long), { at, span, tick: 0 })
const laddersAt = (made, idea, at, span) => maps.ladders.layout(idea.map, journeysOf(made, idea), { at, span, tick: 0 })

// ───── Driving a map ─────

const phone = { width: 390, height: 844 }
const stage = 'document.querySelector("#stage")'
const chrome = await launch({ port: 9371, width: phone.width, height: phone.height })

// A tab on a map of the page, at a size, with whatever else the address asks
async function open(show, { width = phone.width, height = phone.height, flags = '', throttle = 1 } = {}) {
  const page = await chrome.page()
  await page.size(width, height)
  if (throttle !== 1) await page.throttle(throttle)
  await page.goto(`${pageAt}?show=${show}${flags}`, `${stage}?.dataset.mapAt`)
  // The middle of the page, where the wheel is turned
  page.middle = { x: width / 2, y: height / 2 }
  return page
}

// The read-out, once the view has stopped moving: read twice a little apart until both say the same
async function settled(page) {
  let before = ''
  for (let tries = 0; tries < 200; tries++) {
    const read = await page.evaluate(`${stage}.dataset.mapAt`)
    if (read === before) return page.attributes()
    before = read
    await sleep(120)
  }
  throw new Error('The view never came to rest')
}

const wheel = (page, pixels) => page.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: page.middle.x, y: page.middle.y, deltaX: 0, deltaY: pixels })
const keys = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, PageUp: 33, PageDown: 34, Home: 36 }
async function key(page, name) {
  await page.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: keys[name] })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: keys[name] })
}
// A finger down at a point, drawn up or down the screen, and lifted
async function finger(page, x, y0, y1, moves = 12) {
  await page.call('Emulation.setTouchEmulationEnabled', { enabled: true })
  await page.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] })
  for (let move = 1; move <= moves; move++) {
    await sleep(16)
    await page.call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * move) / moves }] })
  }
  await page.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.call('Emulation.setTouchEmulationEnabled', { enabled: false })
}

// Sends the view to a place along the map, by the wheel, and gives the read-out once it is there. perPixel is
// how much of the map a pixel holds
async function send(page, to, perPixel) {
  const from = (await settled(page)).mapAt.at
  await wheel(page, -(to - from) / perPixel)
  return settled(page)
}

// The furthest any place the read-out gives lies from where the layout puts it, in pixels, with how many places
// were read; a place only one of the two holds counts as a whole view off
function apart(read, laid, span) {
  let worst = 0
  let count = 0
  const both = (pairs, items) => {
    const ids = new Set([...pairs.map(([id]) => id), ...items.map((item) => item.id)])
    for (const id of ids) {
      const said = pairs.find(([one]) => one === id)
      const put = items.find((item) => item.id === id)
      worst = Math.max(worst, said && put ? Math.abs(said[1] - put.at) : span)
      count += 1
    }
  }
  both(read.levels, laid.levels)
  both(read.marks, laid.marks)
  return { worst, count }
}

const close = (value, wanted, within) => Math.abs(value - wanted) <= within

try {
  // ───── The timeline ─────

  if (parts.has('timeline')) {
    for (const size of [phone, { width: 844, height: 390 }]) {
      const where = `${size.width} by ${size.height}`
      const page = await open('timeline', size)
      const span = size.height
      const holds = {}
      // It opens on the lens; then the beginning, each of the two early levels, and each of the three marks to
      // come, each brought to the middle of the view but the beginning, which stops at the view's trailing edge
      const places = [['lens', 0.5], ['beginning', -20], ['first fire', -13.6], ['first copy', -4], ['sun', 8.699], ['star', 13], ['hole', 99]]
      let worst = 0
      let read = 0
      for (const [name, to] of places) {
        const attributes = name === 'lens' ? await settled(page) : await send(page, to, 1 / span)
        const at = attributes.mapAt
        const laid = timelineAt(at.at, span)
        const off = apart(at, laid, span)
        const others = Math.max(Math.abs(at.start - laid.start), Math.abs(at.reached - laid.lens.from), Math.abs(at.today - laid.today), Math.abs(at.horizon - laid.horizon.fromEdge))
        worst = Math.max(worst, off.worst, others)
        read += off.count + 4
        holds[name] = at
      }
      values[`timeline ${where}`] = holds
      row('data-map-at reads what the layout gives at seven holds, each place within a pixel', where, `${read} places, the furthest ${round(worst, 3)} px off`, worst <= 1)

      // Where a place stands along the map, in screens from today, from the read-out alone
      const screenOf = (at, place) => at.at + (place - span / 2) / span
      const placeIn = (at, pairs, id) => pairs.find(([one]) => one === id)?.[1]
      const begins = (holds.beginning.reached - holds.beginning.start) / span
      row('the timeline begins 13.8 screens before today', where, `${round(begins, 4)} screens, the view standing at ${holds.beginning.at} with the beginning ${holds.beginning.start} px from its trailing edge`, close(begins, 13.8, 1 / span) && Math.abs(holds.beginning.start) <= 1)
      const between = screenOf(holds['first copy'], placeIn(holds['first copy'], holds['first copy'].levels, 'first-copy')) - screenOf(holds['first fire'], placeIn(holds['first fire'], holds['first fire'].levels, 'first-fire'))
      row('two levels 9.6 billion years apart stand 9.6 screens apart', where, `${round(between, 4)} screens`, close(between, 9.6, 1 / span))
      const width = span / 9
      const lens = holds.lens
      const todayAt = (lens.today - lens.reached) / width
      const back = (lens.today - placeIn(lens, lens.levels, 'hearth')) / width
      const on = (placeIn(lens, lens.levels, 'next-world') - lens.today) / width
      row('under the lens today stands seven widths of nine along, a level 400,000 years back 5.6 powers back and one a century on two powers on', where, `today ${round(todayAt, 3)} widths in; ${round(back, 3)} back; ${round(on, 3)} on; a width is ${round(width, 2)} px`, close(todayAt, 7, 1 / width) && close(back, 5.602, 1 / width) && close(on, 2, 1 / width))
      const past = (name, id) => screenOf(holds[name], placeIn(holds[name], holds[name].marks, id)) - 1
      const [sun, star, hole] = [past('sun', 'sun'), past('star', 'star'), past('hole', 'hole')]
      row('past the lens the marks stand in the eighth screen, at the end of the twelfth and at the end of the ninety-eighth', where, `${round(sun, 3)}, ${round(star, 4)} and ${round(hole, 4)} screens past the lens`, sun > 7 && sun < 8 && close(sun, 7.699, 1 / span) && close(star, 12, 1 / span) && close(hole, 98, 1 / span))
      const edges = Object.values(holds).map((at) => at.horizon)
      row('the horizon keeps one distance from the leading edge at every hold', where, `${[...new Set(edges)].join(', ')} px at ${edges.length} holds`, new Set(edges).size === 1 && edges[0] > 0)
      // The dates on the page, where a line carries one: past the lens each is a power of ten
      const dates = await page.evaluate(`[...document.querySelectorAll('[data-word^="date."]')].filter((word) => !word.hidden).map((word) => word.textContent)`)
      row('ninety-eight screens past the lens a date is said as its power of ten', where, dates.join('; '), dates.length === 1 && dates[0] === 'in 10¹⁰⁰ years')
      if (size === phone) await page.shot(`${shots}timeline-far.png`)
      await page.close()
    }
  }

  // ───── The ladders ─────

  // Every hand the read-out gives, against its power's rate at the focus: how many, and what is wrong with any
  const handFaults = (attributes) => {
    const faults = []
    for (const [power, rate, drawn] of attributes.hand) {
      const wanted = 10 ** (attributes.focus - power)
      if (!close(rate, wanted, wanted * 1e-3)) faults.push(`the hand at ${power} turns ${rate} a second, not ${wanted}`)
      if (drawn !== drawnAs(wanted)) faults.push(`the hand at ${power} is drawn ${drawn}, not ${drawnAs(wanted)}`)
      if ((drawn === 'ring') !== rate > 3) faults.push(`the hand at ${power}, at ${rate} a second, is drawn ${drawn}`)
    }
    return faults
  }

  if (parts.has('ladders')) {
    for (const size of [phone, { width: 844, height: 390 }]) {
      const where = `${size.width} by ${size.height}`
      const page = await open('ladders', size)
      const span = size.height
      const perPower = maps.ladders.layout(scale.map, [], { at: 0, span, tick: 0 }).perPower
      const holds = {}
      let worst = 0
      let read = 0
      let lines = 0
      let lightWorst = 0
      const faults = []
      let hands = 0
      // Home, near the foot and near the top, where the first line and the last are whole in view, a place
      // between two powers, and as far as the view goes either way. None but home stands on a whole power, where
      // a line would end on the view's very edge
      for (const [name, to] of [['home', 0], ['foot', -22.3], ['top', 22.3], ['between', 8.5], ['lowest', -40], ['highest', 40]]) {
        const attributes = name === 'home' ? await settled(page) : await send(page, to, 1 / perPower)
        const at = attributes.mapAt
        const laid = laddersAt(madeUp, scale, at.at, span)
        const placed = { levels: laid.ladders.flatMap((ladder) => ladder.levels.map((level) => ({ id: level.id, at: (level.at - at.at - ladder.home) * laid.perPower + span / 2 }))), marks: laid.ladders.flatMap((ladder) => ladder.marks.map((mark) => ({ id: mark.id, at: (mark.at - at.at - ladder.home) * laid.perPower + span / 2 }))) }
        const inView = (list) => list.filter((one) => one.at >= 0 && one.at <= span)
        const off = apart(at, { levels: inView(placed.levels), marks: inView(placed.marks) }, span)
        worst = Math.max(worst, off.worst)
        read += off.count
        // Each line of light: where it leaves, how far it drops, where it lands, and its two ends
        if (attributes.light.length !== laid.ties.length) faults.push(`${attributes.light.length} lines at ${name}, where the layout has ${laid.ties.length}`)
        for (const [from, drop, lands, fromAt, toAt] of attributes.light) {
          const tie = laid.ties.find((one) => one.from === from)
          if (!tie) {
            faults.push(`a line from ${from} at ${name} that the layout has not`)
            continue
          }
          lightWorst = Math.max(lightWorst, Math.abs(fromAt - tie.fromAt), Math.abs(toAt - tie.toAt), Math.abs(drop - tie.drop) * laid.perPower, Math.abs(lands - tie.to) * laid.perPower)
          lines += 1
        }
        faults.push(...handFaults(attributes).map((fault) => `${fault} at ${name}`))
        hands += attributes.hand.length
        holds[name] = attributes
      }
      values[`ladders ${where}`] = holds
      row('data-map-at reads what the layout gives at six holds, each place within a pixel', where, `${read} places, the furthest ${round(worst, 3)} px off; the view stops at ${holds.lowest.mapAt.at} and at ${holds.highest.mapAt.at}`, worst <= 1 && read > 0 && holds.lowest.mapAt.at === -27 && holds.highest.mapAt.at === 26)
      row('data-light reads what the layout gives, each end within a pixel', where, `${lines} lines, the furthest ${round(lightWorst, 3)} px off`, lightWorst <= 1 && lines > 0 && faults.filter((fault) => fault.includes('line')).length === 0)
      const line = (name, from) => holds[name].light.find(([one]) => one === from)
      const [least, metre, most] = [line('foot', -18), line('home', 0), line('top', 26)]
      row('a line of light drops 8.48 powers, for the smallest size, for one of its unit and for the largest', where, `${least[1]}, ${metre[1]} and ${most[1]} powers`, [least, metre, most].every((one) => one[1] === 8.48))
      row('the first lands half a power above the foot of the other ladder, and the last half a power below its top', where, `the first at ${least[2]}, ${round(least[2] + 27, 2)} above 10⁻²⁷; the last at ${most[2]}, ${round(18 - most[2], 2)} below 10¹⁸`, close(least[2] + 27, 0.52, 0.005) && close(18 - most[2], 0.48, 0.005))
      const rings = Object.values(holds).flatMap((attributes) => attributes.hand)
      row('data-hand gives each hand in view its rate at the focus, and every hand faster than three turns a second is a ring, and no other', where, `${hands} hands at six holds: ${rings.filter((one) => one[2] === 'ring').length} rings, ${rings.filter((one) => one[2] === 'turning').length} turning, ${rings.filter((one) => one[2] === 'still').length} still${faults.length > 0 ? `; ${faults.slice(0, 3).join('; ')}` : ''}`, hands > 0 && faults.length === 0)
      const between = holds.between.hand.filter((one) => one.length === 4 && one[0] >= 8 && one[0] <= 10).map((one) => `${one[0]}: ${one[1]} a second, ${one[2]}`)
      row('between two powers, the hand under the focus is a ring and the one over it turns', where, `focus ${holds.between.focus}; ${between.join('; ')}`, holds.between.focus === 8.5 && holds.between.hand.find((one) => one[0] === 8)[2] === 'ring' && holds.between.hand.find((one) => one[0] === 9)[2] === 'turning')
      await page.close()
    }
  }

  // ───── The hands ─────

  if (parts.has('hands')) {
    // The clock held at two moments, the focus standing on a whole power all the while: how far each hand has
    // turned at each, and so how fast it turns
    const turnedAt = async (show, seconds) => {
      const page = await open(show, { flags: `&at=${seconds}` })
      await sleep(seconds * 1000 + 1500)
      const attributes = await settled(page)
      await page.close()
      return attributes
    }
    for (const [show, name] of [['small', "the small game's ladder"], ['ladders', "the made-up game's ladders"]]) {
      const [early, late] = [await turnedAt(show, 5), await turnedAt(show, 10)]
      values[`hands ${show}`] = { early, late }
      const turned = (attributes, power) => attributes.hand.find((one) => one.length === 4 && one[0] === power)
      const rate = (power) => (turned(late, power)[3] - turned(early, power)[3]) / 5
      row('with the focus on a whole power, the hand at the focus turns once a second and the hand one power up once in ten, read at two holds', name, `focus ${early.focus} and ${late.focus}; at the focus ${turned(early, 0)[3]} and ${turned(late, 0)[3]} turns at 5 and 10 s, ${round(rate(0), 4)} a second; one power up ${turned(early, 1)[3]} and ${turned(late, 1)[3]}, ${round(rate(1), 4)} a second; two up ${round(rate(2), 5)}`, early.focus === 0 && late.focus === 0 && close(rate(0), 1, 1e-3) && close(rate(1), 0.1, 1e-4) && close(rate(2), 0.01, 1e-4))
      const faults = [...handFaults(early), ...handFaults(late)]
      const drawn = late.hand.map((one) => `${one[4] ?? one[0]} ${one[2]}`)
      row('every hand faster than three turns a second is drawn as a ring, and no other', name, `${drawn.join(', ')}${faults.length > 0 ? `; ${faults.slice(0, 3).join('; ')}` : ''}`, faults.length === 0 && late.hand.some((one) => one[2] === 'ring') && late.hand.every((one) => (one[2] === 'ring') === one[1] > 3 && (one[2] === 'ring') === (one[3] === null)))
    }

    // And with the focus moved: sent nine powers up as the page opens, the hands follow it, read at two holds ten
    // seconds apart. The view takes a moment to arrive, so the turns are read to a third of a turn
    const moved = async (seconds) => {
      const page = await open('ladders', { flags: `&at=${seconds}` })
      const perPower = maps.ladders.layout(scale.map, [], { at: 0, span: phone.height, tick: 0 }).perPower
      await wheel(page, -9 * perPower)
      await sleep(seconds * 1000 + 1500)
      const attributes = await settled(page)
      if (seconds === 20) await page.shot(`${shots}ladders-focus-9.png`)
      await page.close()
      return attributes
    }
    const [early, late] = [await moved(10), await moved(20)]
    values['hands moved'] = { early, late }
    const turned = (attributes, power) => attributes.hand.find((one) => one.length === 4 && one[0] === power)
    const rate = (power) => (turned(late, power)[3] - turned(early, power)[3]) / 10
    row('with the focus sent to 10⁹, the hand there turns once a second, the hand one power up once in ten, and the hand at 10¹⁵ stands still', "the made-up game's ladders", `focus ${late.focus}; at 10⁹ ${turned(early, 9)[3]} and ${turned(late, 9)[3]} turns at 10 and 20 s, ${round(rate(9), 3)} a second; at 10¹⁰ ${round(rate(10), 4)}; at 10¹⁵ ${turned(late, 15)[2]}, ${turned(early, 15)[3]} and ${turned(late, 15)[3]} turns; at 10⁸ ${turned(late, 8)[2]}`, late.focus === 9 && close(rate(9), 1, 0.035) && close(rate(10), 0.1, 0.0035) && turned(late, 15)[2] === 'still' && turned(late, 15)[3] === turned(early, 15)[3] && turned(late, 8)[2] === 'ring' && handFaults(late).length === 0)
  }

  // ───── Touch, wheel and keys ─────

  if (parts.has('moves')) {
    // Each map with how much of it a pixel holds, where it opens, and the most its view may stand at
    const moving = [
      { show: 'timeline', name: 'the timeline', perPixelOf: (span) => 1 / span, start: 0.5, most: Infinity },
      { show: 'ladders', name: 'the ladders', perPixelOf: (span) => 1 / maps.ladders.layout(scale.map, [], { at: 0, span, tick: 0 }).perPower, start: 0, most: 26 },
      { show: 'small', name: "the small game's ladder", perPixelOf: (span) => 1 / maps.ladders.layout(small.map, [], { at: 0, span, tick: 0 }).perPower, start: 0, most: 6 },
    ]
    for (const { show, name, perPixelOf, start, most } of moving) {
      const page = await open(show)
      const span = phone.height
      const perPixel = perPixelOf(span)
      const at = async () => (await settled(page)).mapAt.at
      const moves = []
      let before = await at()
      // A move goes as far as it is sent, or as far as the map goes
      const moved = async (how, sent, act) => {
        await act()
        const after = await at()
        const by = Math.min(sent, most - before)
        moves.push({ how, by: round(after - before, 4), wanted: round(by, 4), pass: close(after - before, by, 1.5 * perPixel) })
        before = after
      }
      // A finger drawn 150 pixels down the screen brings what stands above into view, and up again takes it back
      await moved('a finger down', 150 * perPixel, () => finger(page, 200, 300, 450))
      await moved('a finger up', -150 * perPixel, () => finger(page, 200, 450, 300))
      await moved('the mouse dragged down', 120 * perPixel, () => page.drag(200, 300, 200, 420, 200, 10))
      await moved('the wheel up', 240 * perPixel, () => wheel(page, -240))
      await moved('the wheel down', -240 * perPixel, () => wheel(page, 240))
      await moved('the up arrow', 0.12 * span * perPixel, () => key(page, 'ArrowUp'))
      await moved('the down arrow', -0.12 * span * perPixel, () => key(page, 'ArrowDown'))
      await moved(most === Infinity ? 'page up' : 'page up, to the top', 0.9 * span * perPixel, () => key(page, 'PageUp'))
      await key(page, 'Home')
      const home = await at()
      values[`moves ${show}`] = moves
      row('the map moves by touch, by the mouse, by the wheel and by the keys, read from data-map-at', name, `${moves.map((one) => `${one.how} ${one.by} (${one.wanted})`).join('; ')}; Home ${home}`, moves.every((one) => one.pass) && home === start)
      if (show === 'small') {
        // The way back, and a level's button: the small game's map leads to its title and to a card
        await page.evaluate(`document.querySelector('[data-word="level.fixture"]').click()`)
        await page.until(`${stage}.dataset.screen === 'card'`)
        const card = await page.attributes()
        await page.evaluate(`window.host.actions.toMap('fixture')`)
        await page.until(`${stage}.dataset.screen === 'map'`)
        await page.evaluate(`document.querySelector('.map-back').click()`)
        await page.until(`${stage}.dataset.screen === 'title'`)
        const title = await page.attributes()
        row("a level's name on the map opens its card, and the way back leads to the title", name, `${card.screen} of ${card.level}; then ${title.screen}`, card.screen === 'card' && card.level === 'fixture' && title.screen === 'title' && title.level === '')
      }
      await page.close()
    }
  }

  // ───── Frame time ─────

  if (parts.has('timing')) {
    // A frame's work on a map, timed by the page itself over five seconds: throttled four times, and plain on a
    // busy page, whose every frame burns 8 ms first, which is taken off
    const timed = async (show, flags, throttle, to, perPixel) => {
      const page = await open(show, { flags, throttle })
      if (to !== null) await send(page, to, perPixel)
      await sleep(1500)
      await page.evaluate('window.frames(true)')
      await sleep(5000)
      const read = await page.evaluate('window.frames(false)')
      await page.close()
      return read
    }
    const burn = 8
    const timing = [
      { show: 'timeline', name: 'the timeline', places: [{ place: 'its start', to: null }, { place: 'ninety-eight screens past the lens', to: 99 }], perPixel: 1 / phone.height },
      { show: 'ladders', name: 'the ladders', places: [{ place: 'home', to: null }, { place: 'the top', to: 22 }], perPixel: 1 / maps.ladders.layout(scale.map, [], { at: 0, span: phone.height, tick: 0 }).perPower },
    ]
    for (const { show, name, places, perPixel } of timing) {
      const read = []
      for (const { place, to } of places) {
        const throttled = await timed(show, '&tier=phone', 4, to, perPixel)
        const busy = await timed(show, `&tier=phone&load=${burn}`, 1, to, perPixel)
        read.push({ place, throttled, busy, mean: Math.max(throttled.mean, 4 * (busy.mean - burn)) })
      }
      values[`timing ${show}`] = read
      const said = read.map((one) => `${one.place}: throttled a mean of ${round(one.throttled.mean, 3)} and a worst of ${round(one.throttled.worst, 1)} ms over ${one.throttled.count} frames; busy and less the burn ${round(one.busy.mean - burn, 3)} and ${round(one.busy.worst - burn, 1)}, four times which is ${round(4 * (one.busy.mean - burn), 3)}`)
      const [near, far] = read
      // The two agree where neither mean is more than half as large again as the other, or they lie within half a
      // millisecond
      const agree = Math.abs(near.mean - far.mean) <= Math.max(0.5, 0.5 * Math.min(near.mean, far.mean))
      row('frame time on a map at the phone stand-in, at two places, which agree, the mean under 16.7 ms and the worst frame under 33', name, said.join('; '), agree && read.every((one) => one.mean < 16.7 && one.throttled.worst < 33))
    }
  }

  // ───── The site's page ─────

  if (parts.has('site')) {
    const page = await chrome.page()
    await page.size(1280, 720)
    // Each page, the site's and the small game's, opens on its title, and ?level= opens that level's card on each
    await page.goto(base, `${stage}?.dataset.screen === 'title'`)
    const title = await page.attributes()
    await page.goto(`${base}?fixture`, `${stage}?.dataset.screen === 'title'`)
    const smallTitle = await page.attributes()
    await page.goto(`${base}?level=greenwood`, `${stage}?.dataset.screen === 'card'`)
    const card = await page.attributes()
    await page.goto(`${base}?fixture&level=fixture`, `${stage}?.dataset.screen === 'card'`)
    const smallCard = await page.attributes()
    row(
      'each page opens on its title, and ?level= opens that level\'s card on each',
      'the site, and ?fixture',
      `${title.screen}; ${smallTitle.screen}; with ?level= ${card.screen} of ${card.level}; ${smallCard.screen} of ${smallCard.level}, in the look ${smallCard.look}`,
      title.screen === 'title' && smallTitle.screen === 'title' && card.screen === 'card' && card.level === 'greenwood' && smallCard.screen === 'card' && smallCard.level === 'fixture',
    )
    await page.evaluate(`document.querySelector('.card .start').click()`)
    await page.until(`${stage}.dataset.screen === 'playing'`)
    row('a press on the card starts the level', '?fixture', `${(await page.attributes()).screen}`, true)

    // A pilot's run ends on the count the rules give in Node, for the site's level and for both of the small game's
    const runs = [
      { address: '?level=greenwood&pilot&seed=1', made: game, id: 'greenwood' },
      { address: '?fixture&pilot&seed=1', made: fixtureGame, id: 'fixture' },
      { address: '?fixture&level=fixture-far&pilot&seed=1', made: fixtureGame, id: 'fixture-far' },
    ]
    for (const { address, made, id } of runs) {
      const level = made.journeys.flatMap((journey) => journey.levels).find((one) => one.id === id)
      const run = createRun(level, { ...startOf(made, level, emptyProgress), seed: 1, pilot: true })
      while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
      await page.goto(`${base}${address}`, `${stage}?.dataset.result`, 120000)
      const result = (await page.attributes()).result
      row("a pilot's run ends as the rules end it in Node", address, `${result.count} with ${result.stars} stars in ${result.ticks} ticks; in Node ${run.result.count}, ${run.result.stars} and ${run.result.ticks}`, result.finished === run.result.finished && result.count === run.result.count && result.stars === run.result.stars && result.ticks === run.result.ticks)
    }
    await page.close()
  }

  if (parts.has('look')) {
    const wide = { width: 844, height: 390 }
    const pictures = [
      { show: 'small', size: phone, to: null },
      { show: 'timeline', size: phone, to: null },
      { show: 'timeline', size: phone, to: -13.3 },
      { show: 'ladders', size: phone, to: null },
      { show: 'ladders', size: wide, to: null },
      { show: 'timeline', size: wide, to: null },
      { show: 'ladders', size: { width: 1280, height: 800 }, to: null },
    ]
    for (const { show, size, to } of pictures) {
      const page = await open(show, size)
      if (to !== null) await send(page, to, 1 / size.height)
      await sleep(1200)
      const file = `${shots}look-${show}-${size.width}x${size.height}${to === null ? '' : `-at-${to}`}.png`
      await page.shot(file)
      console.log(`${show} at ${size.width} by ${size.height}: ${file}`)
      if (page.log.some((line) => line.startsWith('exception') || line.startsWith('error'))) console.log(page.log.join('\n'))
      await page.close()
    }
  }
} finally {
  await chrome.close()
  rmSync(pageFolder, { recursive: true, force: true })
}

if (!parts.has('look')) {
  const suffix = given.length > 0 ? `-${[...parts].join('-')}` : ''
  writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
}
exit(failed ? 1 : 0)
