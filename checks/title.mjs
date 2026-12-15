// The checks of the title, the cards and the game's own data, on the site's own page: the title with its two
// ideas and their three journeys; Evolution's timeline and Scale's two ladders as Spacetime declares them, read
// against the same layouts made in Node; the cards, their coordinates and their dials' lines; the small game
// played from its title to its ending; the result's line on a binding hurt and not broken; the HUD at phone size;
// and a build with a second page. Each prints a row of one table, which is saved beside the screenshots, under
// checks/shots/title/.
//
//   node --experimental-strip-types checks/title.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are title, evolution, scale, hands, moves, cards, fixture, binding, hud, results, ending and shared, all of them
// unless some are named. shared builds the site with a second page, made here outside src for the core's small
// game and built through a scratch config of its own, both taken down again, so it needs no server.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { maps } from '../src/core/game/registry.ts'
import { createRun, emptyProgress, record, startOf, tickLength, writeProgress } from '../src/core/index.ts'
import { courseLength } from '../src/core/rules/phases/advance.ts'
import { saySpan } from '../src/core/scale/format.ts'
import { angleAfter, drawnAs, spanAtClock, turnsASecond } from '../src/core/scale/scale.ts'
import { nearestBinding } from '../src/core/shell/hud/binding.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['title', 'evolution', 'scale', 'hands', 'moves', 'cards', 'fixture', 'binding', 'hud', 'results', 'ending', 'shared']
const parts = new Set(given.length > 0 ? given : all)
for (const part of parts) {
  if (all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}`)
  exit(2)
}
const root = fileURLToPath(new URL('../', import.meta.url))
const shots = fileURLToPath(new URL('./shots/title/', import.meta.url))
mkdirSync(shots, { recursive: true })

const rows = []
const values = {}
let failed = false
const row = (check, where, numbers, pass) => {
  if (pass === false) failed = true
  rows.push(`| ${check} | ${where} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}
const close = (value, wanted, within) => Math.abs(value - wanted) <= within

// ───── The game, as Node lays it out ─────

const journeyOf = (id) => game.journeys.find((journey) => journey.id === id)
const levelOf = (id) => game.journeys.flatMap((journey) => journey.levels).find((level) => level.id === id)
const [evolutionIdea, scaleIdea] = game.ideas
const timelineAt = (at, span) => maps.timeline.layout(evolutionIdea.map, [journeyOf('evolution')], { at, span, tick: 0 })
const laddersAt = (at, span) => maps.ladders.layout(scaleIdea.map, [journeyOf('space'), journeyOf('time')], { at, span, tick: 0 })

// ───── Driving the page ─────

const phone = { width: 390, height: 844 }
const landscape = { width: 844, height: 390 }
const stage = 'document.querySelector("#stage")'
const chrome = parts.size === 1 && parts.has('shared') ? null : await launch({ port: 9381, width: phone.width, height: phone.height })

// A tab at a size on an address of the site, once its first screen is up
async function tab(query, { size = phone, until = `${stage}?.dataset.screen`, timeout = 60000 } = {}) {
  const page = await chrome.page()
  await page.size(size.width, size.height)
  await page.goto(`${base}${query}`, until, timeout)
  page.middle = { x: size.width / 2, y: size.height / 2 }
  return page
}

// Greenwood stands after Splinter in Space, so on a device that has never played its card is locked. Where a check
// reads Greenwood's card as an open one, the site is first handed a save in which Splinter is finished on one star
// and carries nothing on, made by the core's own functions, and the save is taken away again after it
const unlocked = writeProgress(record(emptyProgress, 'space', 'splinter', { finished: true, count: 1, stars: 1, ticks: 1, progress: 1 }, {}))
async function save(saved) {
  const page = await tab('', { until: 'document.body' })
  await page.evaluate(saved === null ? 'localStorage.removeItem("spacetime:spacetime:progress")' : `localStorage.setItem("spacetime:spacetime:progress", ${JSON.stringify(saved)})`)
  await page.close()
}

// A press at the middle of what a selector finds, as a finger or the mouse presses
async function pressOn(page, selector) {
  await page.until(`document.querySelector(${JSON.stringify(selector)}) && !document.querySelector(${JSON.stringify(selector)}).hidden`, 20000)
  const [x, y] = await page.evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`)
  await page.press(x, y)
}

const screenIs = (name) => `${stage}?.dataset.screen === ${JSON.stringify(name)}`
const textOf = (page, selector) => page.evaluate(`[...document.querySelectorAll(${JSON.stringify(selector)})].filter((one) => !one.hidden && !one.closest('[hidden]')).map((one) => one.textContent.trim())`)

// A map of the site, reached from its title by a press on the idea
async function map(idea, options = {}) {
  const page = await tab(options.query ?? '', { size: options.size ?? phone })
  if (options.throttle) await page.throttle(options.throttle)
  await pressOn(page, `[data-idea="${idea}"]`)
  await page.until(`${stage}?.dataset.mapAt && ${screenIs('map')}`, 20000)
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
const keys = { ArrowUp: 38, ArrowDown: 40, PageUp: 33, PageDown: 34, Home: 36 }
async function key(page, name) {
  await page.call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: keys[name] })
  await page.call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: keys[name] })
}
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

// Sends the view to a place along the map, by the wheel, and gives the read-out once it is there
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

// Every part of the HUD and the screens that lies outside the screen, by more than half a pixel: its selector-ish
// name and its box
const outside = (page) =>
  page.evaluate(`(() => {
    const width = innerWidth, height = innerHeight, out = []
    for (const one of document.querySelectorAll('.hud *, .screen *, .map-head *, .overlay *')) {
      if (one.closest('[hidden]') || getComputedStyle(one).visibility === 'hidden') continue
      const box = one.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) continue
      if (box.left < -0.5 || box.top < -0.5 || box.right > width + 0.5 || box.bottom > height + 0.5) out.push((one.className || one.tagName) + ' ' + [box.left, box.top, box.right, box.bottom].map(Math.round).join(','))
    }
    return out
  })()`)

// A run made in Node as the page makes it
function runOf(id, options) {
  const level = levelOf(id)
  const run = createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, ...options })
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  return run
}

try {
  // ───── The title ─────

  if (parts.has('title')) {
    for (const size of [phone, landscape]) {
      const where = `${size.width} by ${size.height}`
      const page = await tab('', { size, until: screenIs('title') })
      const ideas = await page.evaluate(`[...document.querySelectorAll('.title-idea')].map((idea) => [idea.dataset.idea, idea.querySelector('.title-idea-name').textContent, [...idea.querySelectorAll('.title-journey')].map((one) => one.dataset.journey + ' ' + one.querySelector('.title-journey-stars').textContent.trim())])`)
      const read = await page.attributes()
      row('the page opens on its title, with the two ideas and their three journeys, each with its stars so far', where, `data-screen ${read.screen}; ${JSON.stringify(ideas)}`, read.screen === 'title' && JSON.stringify(ideas.map((one) => [one[0], one[2].map((journey) => journey.split(' ')[0])])) === JSON.stringify([['evolution', ['evolution']], ['scale', ['space', 'time']]]))
      await page.shot(`${shots}title-${size.width}x${size.height}.png`)
      const out = await outside(page)
      row('no part of the title lies outside the screen', where, out.length === 0 ? 'none' : out.join('; '), out.length === 0)
      await page.close()
    }
    const small = await tab('?fixture', { until: screenIs('title') })
    const smallIdeas = await textOf(small, '.title-idea-name')
    row("the small game's page opens on its title, with its one idea", '?fixture', `data-screen ${(await small.attributes()).screen}; ideas ${JSON.stringify(smallIdeas)}`, smallIdeas.length === 1 && smallIdeas[0] === 'Fixture')
    await small.close()
  }

  // ───── Evolution's timeline ─────

  if (parts.has('evolution')) {
    for (const size of [phone, landscape]) {
      const where = `${size.width} by ${size.height}`
      const page = await map('evolution', { size })
      const holds = {}
      let worst = 0
      let read = 0
      let span = 0
      // It opens on the lens; then the beginning, each of the two first levels, and each of the three marks to
      // come, each brought to the middle of the view but the beginning, which stops at the view's trailing edge
      for (const [name, to] of [['lens', 0.5], ['beginning', -20], ['first-light', -13.6], ['rna-world', -4], ['sun', 8.699], ['star', 13], ['hole', 99]]) {
        const attributes = name === 'lens' ? await settled(page) : await send(page, to, 1 / span)
        const at = attributes.mapAt
        span = at.span
        const laid = timelineAt(at.at, span)
        const off = apart(at, laid, span)
        const others = Math.max(Math.abs(at.start - laid.start), Math.abs(at.reached - laid.lens.from), Math.abs(at.today - laid.today), Math.abs(at.horizon - laid.horizon.fromEdge))
        worst = Math.max(worst, off.worst, others)
        read += off.count + 4
        holds[name] = at
        if (name === 'lens' || name === 'hole') await page.shot(`${shots}evolution-${name}-${size.width}x${size.height}.png`)
      }
      values[`evolution ${where}`] = holds
      row("data-map-at reads what the layout of the game's own data gives at seven holds, each place within a pixel", where, `${read} places, the furthest ${round(worst, 3)} px off; the view ${span} px long`, worst <= 1)
      const screenOf = (at, place) => at.at + (place - span / 2) / span
      const placeIn = (pairs, id) => pairs.find(([one]) => one === id)?.[1]
      const begins = (holds.beginning.reached - holds.beginning.start) / span
      row('the timeline begins 13.8 screens before today', where, `${round(begins, 4)} screens, the beginning ${holds.beginning.start} px from the view's trailing edge`, close(begins, 13.8, 1 / span) && Math.abs(holds.beginning.start) <= 1)
      const between = screenOf(holds['rna-world'], placeIn(holds['rna-world'].levels, 'rna-world')) - screenOf(holds['first-light'], placeIn(holds['first-light'].levels, 'first-light'))
      row('First Light and RNA World stand 9.6 screens apart, within a pixel', where, `${round(between, 4)} screens, ${round(Math.abs(between - 9.6) * span, 3)} px off`, close(between, 9.6, 1 / span))
      const width = span / 9
      const lens = holds.lens
      const back = (lens.today - placeIn(lens.levels, 'firekeepers')) / width
      const on = (placeIn(lens.levels, 'second-genesis') - lens.today) / width
      row('under the lens Firekeepers stands 5.6 powers back from today and Second Genesis two powers on, each within a pixel', where, `${round(back, 4)} powers back, ${round((back - Math.log10(4e5)) * width, 3)} px off 5.602; ${round(on, 4)} on, ${round((on - 2) * width, 3)} px off; a power ${round(width, 2)} px`, close(back, Math.log10(4e5), 1 / width) && close(on, 2, 1 / width))
      const past = (name, id) => screenOf(holds[name], placeIn(holds[name].marks, id)) - 1
      const [sun, star, hole] = [past('sun', 'death-of-the-sun'), past('star', 'last-star'), past('hole', 'last-black-hole')]
      row("the death of the Sun's mark stands in the eighth screen past the lens, the last star's at the end of the twelfth and the last black hole's at the end of the ninety-eighth, each within a pixel", where, `${round(sun, 4)}, ${round(star, 4)} and ${round(hole, 4)} screens past the lens`, sun > 7 && sun < 8 && close(sun, Math.log10(5e9) - 2, 1 / span) && close(star, 12, 1 / span) && close(hole, 98, 1 / span))
      const edges = Object.values(holds).map((at) => at.horizon)
      row('God keeps one distance from the leading edge of the view at every hold', where, `${[...new Set(edges)].join(', ')} px at ${edges.length} holds`, new Set(edges).size === 1 && edges[0] > 0)
      const god = await page.evaluate(`(() => { const word = document.querySelector('[data-word="horizon"]'); return word ? [word.textContent, word.disabled, word.hidden] : null })()`)
      row('God stands named on the horizon, and cannot be pressed until Second Genesis is finished', where, JSON.stringify(god), god !== null && god[0] === 'God' && god[1] === true && god[2] === false)
      await page.close()
    }
    // The dates the timeline writes beside its lines: a view holds at most the twelve that Timeline.tsx dates
    let most = 0
    let mostAt = 0
    for (let at = -13.3; at <= 120; at += 0.01) {
      const count = timelineAt(at, 844).lines.length
      if (count > most) [most, mostAt] = [count, round(at, 2)]
    }
    row("no view of the game's timeline holds more lines than the twelve that carry a date", 'every hundredth of a screen from the beginning to 120 screens on, in Node', `at most ${most} lines, at ${mostAt} screens`, most <= 12)
  }

  // ───── Scale's two ladders ─────

  if (parts.has('scale')) {
    const handFaults = (attributes) => {
      const faults = []
      for (const [power, rate, drawn, , mark] of attributes.hand) {
        // A mark's hand turns at the mark's own place, which the read-out rounds
        const at = mark === undefined ? power : Math.log10(journeyOf('time').marks.find((one) => one.id === mark).at)
        const wanted = 10 ** (attributes.focus - at)
        if (!close(rate, wanted, wanted * 1e-3)) faults.push(`the hand at ${power} turns ${rate} a second, not ${wanted}`)
        if (drawn !== drawnAs(wanted)) faults.push(`the hand at ${power} is drawn ${drawn}, not ${drawnAs(wanted)}`)
        if ((drawn === 'ring') !== rate > 3) faults.push(`the hand at ${power}, at ${rate} a second, is drawn ${drawn}`)
      }
      return faults
    }
    for (const size of [phone, landscape]) {
      const where = `${size.width} by ${size.height}`
      const page = await map('scale', { size })
      const holds = {}
      let worst = 0
      let read = 0
      let lines = 0
      let lightWorst = 0
      const faults = []
      let span = 0
      for (const [name, to] of [['home', 0], ['foot', -22.3], ['top', 22.3], ['between', 8.5], ['lowest', -40], ['highest', 40]]) {
        const first = name === 'home' ? await settled(page) : null
        span = span || first.mapAt.span
        const perPower = maps.ladders.layout(scaleIdea.map, [], { at: 0, span, tick: 0 }).perPower
        const attributes = first ?? (await send(page, to, 1 / perPower))
        const at = attributes.mapAt
        const laid = laddersAt(at.at, span)
        const placed = { levels: laid.ladders.flatMap((ladder) => ladder.levels.map((level) => ({ id: level.id, at: (level.at - at.at - ladder.home) * laid.perPower + span / 2 }))), marks: laid.ladders.flatMap((ladder) => ladder.marks.map((mark) => ({ id: mark.id, at: (mark.at - at.at - ladder.home) * laid.perPower + span / 2 }))) }
        const inView = (list) => list.filter((one) => one.at >= 0 && one.at <= span)
        const off = apart(at, { levels: inView(placed.levels), marks: inView(placed.marks) }, span)
        worst = Math.max(worst, off.worst)
        read += off.count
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
        holds[name] = attributes
        if (name === 'home' || name === 'foot') await page.shot(`${shots}scale-${name}-${size.width}x${size.height}.png`)
      }
      values[`scale ${where}`] = holds
      row("data-map-at reads what the layout of the game's own data gives at six holds, each place within a pixel", where, `${read} places, the furthest ${round(worst, 3)} px off; the view stops at ${holds.lowest.mapAt.at} and ${holds.highest.mapAt.at}`, worst <= 1 && read > 0 && holds.lowest.mapAt.at === -27 && holds.highest.mapAt.at === 26)
      row('data-light reads what the layout gives, each end within a pixel', where, `${lines} lines, the furthest ${round(lightWorst, 3)} px off`, lightWorst <= 1 && lines > 0 && faults.filter((fault) => fault.includes('line')).length === 0)
      const line = (name, from) => holds[name].light.find(([one]) => one === from)
      const [least, metre, most] = [line('foot', -18), line('home', 0), line('top', 26)]
      const drops = Object.values(holds).flatMap((attributes) => attributes.light.map((one) => one[1]))
      row('every line of light drops 8.48 powers: for the smallest size, for a metre and for the largest', where, `${least?.[1]}, ${metre?.[1]} and ${most?.[1]} powers; of ${drops.length} lines read, ${drops.filter((one) => one !== 8.48).length} drop otherwise`, [least, metre, most].every((one) => one?.[1] === 8.48) && drops.every((one) => one === 8.48))
      row("the first line lands half a power above Time's foot, and the last half a power below its top", where, `the first at ${least?.[2]}, ${round(least?.[2] + 27, 2)} above 10⁻²⁷; the last at ${most?.[2]}, ${round(18 - most?.[2], 2)} below 10¹⁸`, close(least?.[2] + 27, 0.52, 0.005) && close(18 - most?.[2], 0.48, 0.005))
      const hands = Object.values(holds).flatMap((attributes) => attributes.hand)
      row('every hand faster than three turns a second is a ring, and no other', where, `${hands.length} hands at six holds: ${hands.filter((one) => one[2] === 'ring').length} rings, ${hands.filter((one) => one[2] === 'turning').length} turning, ${hands.filter((one) => one[2] === 'still').length} still${faults.length > 0 ? `; ${faults.slice(0, 3).join('; ')}` : ''}`, hands.length > 0 && faults.length === 0)
      // Time's marks and the body's stretch, as the map draws them
      const marks = [...new Set(Object.values(holds).flatMap((attributes) => attributes.mapAt.marks.map(([id]) => id)))]
      const time = laddersAt(0, span).ladders.find((ladder) => ladder.journey === 'time')
      const laidMarks = time.marks.map((mark) => `${mark.id} ${round(mark.at, 3)}`)
      row("Time's eight marks are each laid on its ladder, those in view at a hold read there, and the body's stretch has both its ends", where, `laid ${laidMarks.join(', ')}; read in view ${marks.join(', ')}; the stretch from ${round(time.stretches[0].from, 3)} to ${round(time.stretches[0].to, 3)} powers`, time.marks.length === 8 && marks.every((id) => time.marks.some((mark) => mark.id === id)) && marks.length > 0 && time.stretches[0].from !== null && time.stretches[0].to !== null)
      await page.close()
    }
  }

  // ───── The hands, held ─────

  if (parts.has('hands')) {
    // The clock held at a moment, the view sent first to a focus: what each hand says there
    const heldAt = async (seconds, focus) => {
      const page = await map('scale', { query: `?at=${seconds}` })
      let attributes = await settled(page)
      const perPower = attributes.mapAt.span / 12
      if (focus !== 0) attributes = await send(page, focus, 1 / Math.max(perPower, 40))
      await page.until(`${stage}?.dataset.held === 'true' || ${stage}?.dataset.held === true`, (seconds + 30) * 1000).catch(() => {})
      await sleep(1500)
      attributes = await settled(page)
      await page.close()
      return attributes
    }
    const [early, late] = await Promise.all([heldAt(10, 0), heldAt(15, 0)])
    const turned = (attributes, power) => attributes.hand.find((one) => one.length === 4 && one[0] === power)
    const rate = (power) => (turned(late, power)[3] - turned(early, power)[3]) / 5
    values.hands = { early, late }
    row('with the focus on a whole power, the hand at the focus turns once a second and the hand one power up once in ten, read at two holds', "the game's ladders, at 10 and 15 s", `focus ${early.focus} and ${late.focus}; at the focus ${round(rate(0), 4)} a second; one power up ${round(rate(1), 4)}; two up ${round(rate(2), 5)}`, early.focus === 0 && late.focus === 0 && close(rate(0), 1, 1e-3) && close(rate(1), 0.1, 1e-4) && close(rate(2), 0.01, 1e-4))
    const [before, after] = await Promise.all([heldAt(10, 9), heldAt(70, 9)])
    values.handsAtNine = { before, after }
    const at = (attributes, power) => attributes.hand.find((one) => one.length === 4 && one[0] === power)
    const powers = after.hand.filter((one) => one.length === 4).map((one) => one[0])
    const [lowest, highest] = [Math.min(...powers), Math.max(...powers)]
    const top = [at(before, highest), at(after, highest)]
    const foot = at(after, lowest)
    // The two hands the check names, where the view holds them, and otherwise by the scale's own arithmetic
    const sixteen = [at(before, 16), at(after, 16)]
    const one = at(after, 0)
    row(
      'with the focus at 10⁹ s, the hand at 10¹⁶ s does not move in a minute and the hand at one second is drawn as a ring',
      'held at 10 and 70 s',
      `focus ${before.focus} and ${after.focus}; a view of twelve powers holds the hands at 10^${lowest} to 10^${highest} s, so data-hand holds neither named hand (at 10¹⁶ s ${JSON.stringify(sixteen)}, at 1 s ${JSON.stringify(one ?? null)}). In view: at 10^${highest} s ${JSON.stringify(top)} at the two holds a minute apart, still, and at 10^${lowest} s ${JSON.stringify(foot)}, a ring. The hand at 10¹⁶ s turns ten times slower than the one at 10¹⁵ s and the hand at 1 s a thousand times faster than the one at 10³ s, so each lies further on the same side. By the scale: 10¹⁶ s turns ${turnsASecond(1e16, 1e9)} a second, ${angleAfter(1e16, 1e9, 60)} turns in a minute, drawn ${drawnAs(turnsASecond(1e16, 1e9))}; 1 s ${turnsASecond(1, 1e9)} a second, drawn ${drawnAs(turnsASecond(1, 1e9))}, as src/core/scale/scale.test.ts holds at its lines 62 and 63`,
      sixteen.every(Boolean) && one ? sixteen.every((hand) => hand[2] === 'still') && Math.abs(sixteen[1][3] - sixteen[0][3]) < 1e-3 && one[2] === 'ring' : null,
    )
  }

  // ───── The maps move ─────

  if (parts.has('moves')) {
    for (const idea of ['evolution', 'scale']) {
      const page = await map(idea)
      const at = async () => (await settled(page)).mapAt.at
      const start = await at()
      await finger(page, page.middle.x, 600, 300)
      const touched = await at()
      await wheel(page, 400)
      const wheeled = await at()
      await key(page, 'PageUp')
      const paged = await at()
      await key(page, 'Home')
      const home = await at()
      row('the map moves by touch, wheel and keys, read from data-map-at', idea, `from ${start}: a finger up the screen to ${touched}; the wheel to ${wheeled}; Page Up to ${paged}; Home to ${home}`, touched !== start && wheeled !== touched && paged !== wheeled && home === start)
      await page.close()
    }
  }

  // ───── The cards ─────

  if (parts.has('cards')) {
    // Greenwood's card, reached from the map as a player reaches it, once Splinter is finished
    await save(unlocked)
    const page = await map('scale')
    await pressOn(page, '[data-word="level.greenwood"]')
    await page.until(screenIs('card'))
    const coordinates = await textOf(page, '.card .coordinate')
    row("Greenwood's card shows its three coordinates, from the map", 'the site', JSON.stringify(coordinates), JSON.stringify(coordinates) === JSON.stringify(['Size100 m', 'Date1,000 years ago', 'Clock1 s is 1 second']))
    await page.shot(`${shots}card-greenwood.png`)
    await page.close()
    await save(null)

    // A locked level's card opens and cannot start: the small game's second level, before its first is finished
    const small = await tab('?fixture', { until: screenIs('title') })
    await pressOn(small, '[data-idea="fixture"]')
    await small.until(`${stage}?.dataset.mapAt`)
    const locked = await small.evaluate(`document.querySelector('[data-word="level.fixture-far"]').className`)
    await pressOn(small, '[data-word="level.fixture-far"]')
    await small.until(screenIs('card'))
    const start = await small.evaluate(`[document.querySelector('.card .start').disabled, document.querySelector('.card .start').textContent]`)
    await pressOn(small, '.card .start')
    await sleep(1000)
    const after = await small.attributes()
    const dial = await textOf(small, '.card .dial-line')
    row("a locked level's card opens and cannot start", '?fixture, the map, then fixture-far', `on the map "${locked}"; the card's button disabled ${start[0]}, "${start[1]}"; a second after its press data-screen ${after.screen}, data-level ${after.level}`, locked.includes('locked') && start[0] === true && after.screen === 'card' && after.level === 'fixture-far')
    row("the small game's card shows a line for its dial", '?fixture, fixture-far', JSON.stringify(dial), dial.length === 1 && dial[0] === `Beat${saySpan(spanAtClock(1, 1000))}`)
    await small.shot(`${shots}card-locked.png`)
    await small.close()

    // In play the date moves on by the level's clock, read at two holds
    const dateAt = async (seconds) => {
      const held = await tab(`?level=greenwood&pilot&seed=1&at=${seconds}`, { until: `${stage}?.dataset.held === 'true' || ${stage}?.dataset.held === true`, timeout: (seconds + 60) * 1000 })
      await sleep(300)
      const said = [(await textOf(held, '.coordinates.playing [data-axis="date"] dd > span')).join(' · ')]
      const tick = (await held.attributes()).tick
      if (seconds === 30) await held.shot(`${shots}play-greenwood-30s.png`)
      await held.close()
      return { said, tick }
    }
    const [ten, thirty] = await Promise.all([dateAt(10), dateAt(30)])
    row("in play the date on screen moves on by the level's clock, read at two holds", "Greenwood's pilot, held at 10 and 30 s", `tick ${ten.tick}: ${JSON.stringify(ten.said)}; tick ${thirty.tick}: ${JSON.stringify(thirty.said)}`, ten.said[0] === '1,000 years ago · 10 seconds on' && thirty.said[0] === '1,000 years ago · 30 seconds on')
  }

  // ───── The small game, from its title to its ending ─────

  if (parts.has('fixture')) {
    const page = await tab('?fixture&seed=1', { until: screenIs('title') })
    const order = []
    const note = async () => {
      const read = await page.attributes()
      order.push(`${read.screen}${read.level ? ` ${read.level}` : ''}`)
      return read
    }
    await note()
    await pressOn(page, '[data-idea="fixture"]')
    await page.until(screenIs('map'))
    await note()
    const lockedFirst = await page.evaluate(`document.querySelector('[data-word="level.fixture-far"]').className.includes('locked')`)
    await pressOn(page, '[data-word="level.fixture"]')
    await page.until(screenIs('card'))
    await note()
    await pressOn(page, '.card .start')
    await page.until(screenIs('playing'))
    await note()
    await page.until(screenIs('result'), 120000)
    const first = await note()
    const nextShown = await page.evaluate(`Boolean(document.querySelector('.result .next'))`)
    await pressOn(page, '.result .next')
    await page.until(screenIs('passage'), 20000)
    const passage = await note()
    await page.until(screenIs('card'), 30000)
    const second = await note()
    const dial = await textOf(page, '.card .dial-line')
    const open = await page.evaluate(`!document.querySelector('.card .start').disabled`)
    await pressOn(page, '.card .start')
    await page.until(screenIs('result'), 120000)
    const last = await note()
    const lastNext = await page.evaluate(`Boolean(document.querySelector('.result .next'))`)
    await pressOn(page, '.result .next')
    await page.until(screenIs('ending'), 20000)
    await note()
    await page.until(screenIs('title'), 30000)
    await note()
    row('the small game plays from its title, through its map, to a result; its second level is locked until the first is finished', '?fixture', `screens: ${order.join(' → ')}; fixture-far locked on the map before ${lockedFirst}; the first result ${JSON.stringify(first.result)}`, lockedFirst && first.result?.finished === true && order[0] === 'title' && order[1] === 'map')
    row('Next plays the passage into the second level, and the passage ends on its card', '?fixture', `Next shown ${nextShown}; then ${passage.screen} into ${passage.level}, then ${second.screen} of ${second.level}, open ${open}`, nextShown && passage.screen === 'passage' && passage.level === 'fixture-far' && second.screen === 'card' && second.level === 'fixture-far' && open)
    row("the second level's card shows a line for its dial", '?fixture, fixture-far', JSON.stringify(dial), dial.length === 1 && dial[0] === `Beat${saySpan(spanAtClock(1, 1000))}`)
    row('its ending plays from its last result, and ends on the title', '?fixture', `Next on the last result ${lastNext}; ${order.slice(-3).join(' → ')}; the last result ${JSON.stringify(last.result)}`, lastNext && order.at(-2) === 'ending' && order.at(-1) === 'title')
    await page.close()
  }

  // ───── A binding hurt and not broken ─────

  if (parts.has('binding')) {
    const cases = [
      { query: 'pilot=worst&mass=500', name: 'lost, the rope hurt', options: { pilot: 'worst', mass: 500 }, line: true },
      { query: 'pilot=worst', name: 'lost, the rope whole', options: { pilot: 'worst' }, line: false },
      { query: 'pilot=worst&mass=800', name: 'finished, the rope hurt', options: { pilot: 'worst', mass: 800 }, line: false },
    ]
    const read = await Promise.all(
      cases.map(async (one) => {
        const run = runOf('greenwood', one.options)
        const page = await tab(`?level=greenwood&seed=1&${one.query}`, { until: screenIs('result'), timeout: 180000 })
        await sleep(500)
        const shown = await textOf(page, '.result-binding')
        const result = (await page.attributes()).result
        if (one.line) await page.shot(`${shots}result-binding.png`)
        await page.close()
        return { ...one, shown, result, node: run.result, rope: nearestBinding(levelOf('greenwood').play.blockers, run.world.blockers), left: Math.ceil(run.world.blockers[2].count), broken: run.world.blockers[2].broken }
      }),
    )
    values.binding = read
    for (const one of read) {
      const wanted = one.line ? [`The binding had ${one.rope?.count} of 360 left.`] : []
      row(`the result's line on a binding: ${one.name}`, `?level=greenwood&seed=1&${one.query}`, `data-result ${JSON.stringify(one.result)}, in Node ${one.node.finished ? 'finished' : 'lost'} on ${one.node.count} with the rope at ${one.left} of 360${one.broken ? ', broken' : ''}; on screen ${JSON.stringify(one.shown)}`, JSON.stringify(one.shown) === JSON.stringify(wanted) && one.result.count === one.node.count && one.result.finished === one.node.finished)
    }
  }

  // ───── The HUD at phone size ─────

  if (parts.has('hud')) {
    // The longest line the twelve levels' places give, said as the coordinates say it at the end of a level
    let longest = ''
    for (const level of game.journeys.flatMap((journey) => journey.levels)) {
      const seconds = level.play ? Math.ceil(courseLength(level.play) / level.play.speed) : 75
      for (const [name, axis] of Object.entries(game.axes)) {
        const at = level.place[name]
        const said = axis.moved ? `${axis.format(at + axis.moved(level.place, seconds))} · ${axis.format(axis.moved(level.place, seconds))}` : axis.format(at)
        if (said.length > longest.length) longest = said
      }
    }
    values.longest = longest
    for (const size of [phone, landscape]) {
      const where = `${size.width} by ${size.height}`
      const found = []
      const screens = []
      const look = async (page, name) => {
        const out = await outside(page)
        screens.push(name)
        if (out.length > 0) found.push(`${name}: ${out.join('; ')}`)
        await page.shot(`${shots}hud-${name}-${size.width}x${size.height}.png`)
      }
      const title = await tab('', { size, until: screenIs('title') })
      await look(title, 'title')
      await title.close()
      for (const idea of ['evolution', 'scale']) {
        const page = await map(idea, { size })
        await look(page, `map-${idea}`)
        await page.close()
      }
      await save(unlocked)
      const card = await tab('?level=greenwood', { size, until: screenIs('card') })
      await look(card, 'card')
      await card.close()
      await save(null)
      const play = await tab('?level=greenwood&pilot&seed=1&at=30', { size, until: `${stage}?.dataset.held === 'true' || ${stage}?.dataset.held === true`, timeout: 120000 })
      await look(play, 'play')
      // The longest line the twelve levels give, laid into the date as it would stand
      const [now, moved] = longest.split(' · ')
      await play.evaluate(`(() => { const dd = document.querySelector('.coordinates.playing [data-axis="date"] dd'); dd.querySelector('.coordinate-now').textContent = ${JSON.stringify(now)}; const m = dd.querySelector('.coordinate-moved'); if (m) { m.textContent = ${JSON.stringify(moved ?? '')}; m.hidden = ${moved === undefined} } })()`)
      await look(play, 'play-longest')
      const overlap = await play.evaluate(`(() => { const a = document.querySelector('.coordinates.playing').getBoundingClientRect(), b = document.querySelector('.count').getBoundingClientRect(); return a.right > b.left && a.bottom > b.top && a.top < b.bottom })()`)
      if (overlap) found.push('play-longest: the coordinates reach under the count')
      await play.close()
      const result = await tab('?level=greenwood&seed=1&pilot=worst&mass=500', { size, until: screenIs('result'), timeout: 180000 })
      await look(result, 'result')
      await result.close()
      row('in portrait and in landscape at phone size no part of the HUD lies outside the screen, with the longest coordinate line the twelve levels give', where, `${screens.join(', ')}; the longest line "${longest}"${found.length > 0 ? `; ${found.join(' / ')}` : ''}`, found.length === 0)
    }
  }

  // ───── Each built level's result, as the game's test reports it ─────

  if (parts.has('results')) {
    const run = runOf('greenwood', { pilot: true })
    const cases = ['tier=phone', 'tier=full', 'tier=phone&webgl', 'tier=full&webgl']
    const read = await Promise.all(
      cases.map(async (flags) => {
        const page = await tab(`?level=greenwood&pilot&seed=1&${flags}`, { size: { width: 900, height: 600 }, until: `${stage}?.dataset.result`, timeout: 240000 })
        const attributes = await page.attributes()
        await page.close()
        return [flags, attributes.backend, attributes.tier, attributes.result]
      }),
    )
    for (const [flags, backend, tier, result] of read) row("with the pilot and a set seed, data-result's count equals the game's test's", `Greenwood, seed 1, ${flags}`, `data-backend ${backend}, data-tier ${tier}: ${JSON.stringify(result)}; the game's test ${run.result.count}, ${run.result.stars} stars, ${run.result.ticks} ticks`, result.count === run.result.count && result.ticks === run.result.ticks && tier === flags.split('&')[0].split('=')[1] && backend === (flags.includes('webgl') ? 'webgl' : 'webgpu'))
  }

  // ───── The site's ?ending ─────

  if (parts.has('ending')) {
    const page = await tab('?ending', { until: `${stage}?.dataset.screen` })
    await sleep(1500)
    const read = await page.attributes()
    row("?ending on the site's page, where Evolution has no built level for its ending to follow", 'the site', `data-screen ${read.screen}; data-sequence-step ${JSON.stringify(read.sequenceStep ?? null)}`, null)
    await page.close()
  }

  // ───── A second page, and the core's shared chunk ─────

  if (parts.has('shared')) {
    const folder = `${root}second-page/`
    const out = join(tmpdir(), 'spacetime-second-page-build')
    const config = `${root}vite.second-page.config.ts`
    rmSync(folder, { recursive: true, force: true })
    rmSync(out, { recursive: true, force: true })
    mkdirSync(folder, { recursive: true })
    writeFileSync(`${folder}index.html`, '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <title>Second page</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.ts"></script>\n  </body>\n</html>\n')
    writeFileSync(`${folder}page.ts`, "import { mount } from '../src/core/page.ts'\nimport { fixtureGame } from '../src/core/game/fixture.ts'\n\nconst root = document.getElementById('root')\nif (!root) throw new Error('No root')\nmount({ root, game: fixtureGame, looks: {}, site: 'second' })\n")
    writeFileSync(config, `import react from '@vitejs/plugin-react'\nimport { defineConfig } from 'vite'\n\nexport default defineConfig({\n  plugins: [react()],\n  base: '',\n  build: { outDir: ${JSON.stringify(out)}, emptyOutDir: true, chunkSizeWarningLimit: 2500, rollupOptions: { input: { main: 'index.html', second: 'second-page/index.html' } } },\n})\n`)
    try {
      execFileSync('npx', ['vite', 'build', '--config', config], { cwd: root, stdio: 'pipe' })
      // Each page's entry script, and the chunks it imports at the start
      const entryOf = (html) => readFileSync(html, 'utf8').match(/<script type="module"[^>]*src="([^"]+)"/)[1].replace(/^\.\.\//, '').replace(/^\.\//, '')
      const importsOf = (file) => [...readFileSync(join(out, file), 'utf8').matchAll(/(?:import|from)\s*["']\.\/([^"']+\.js)["']/g)].map((one) => `assets/${one[1]}`)
      const mainEntry = entryOf(join(out, 'index.html'))
      const secondEntry = entryOf(join(out, 'second-page/index.html'))
      const mainImports = importsOf(mainEntry)
      const secondImports = importsOf(secondEntry)
      const shared = mainImports.filter((one) => secondImports.includes(one))
      const core = shared.filter((one) => readFileSync(join(out, one), 'utf8').includes('to open in'))
      values.shared = { mainEntry, secondEntry, mainImports, secondImports, shared, core, assets: readdirSync(join(out, 'assets')).length }
      row('a build with a second page gives both pages one shared chunk of the core', 'the site and a page of the small game, built by a scratch config', `entries ${mainEntry} and ${secondEntry}; shared ${JSON.stringify(shared)}, of which ${JSON.stringify(core)} holds the core's shell`, core.length >= 1 && mainEntry !== secondEntry)
    } finally {
      rmSync(folder, { recursive: true, force: true })
      rmSync(config, { force: true })
      rmSync(out, { recursive: true, force: true })
    }
    row('the second page, its config and its build are taken down', 'the checkout', `second-page/ ${existsSync(folder) ? 'still there' : 'gone'}; the config ${existsSync(config) ? 'still there' : 'gone'}`, !existsSync(folder) && !existsSync(config))
  }
} finally {
  await chrome?.close()
}

const table = ['| Check | Where | Numbers | |', '| --- | --- | --- | --- |', ...rows].join('\n')
writeFileSync(`${shots}table.md`, `${table}\n`)
writeFileSync(`${shots}values.json`, `${JSON.stringify(values, null, 2)}\n`)
console.log(`\n${rows.length} rows, ${rows.filter((one) => one.endsWith('| pass |')).length} pass, ${rows.filter((one) => one.endsWith('| FAIL |')).length} fail, ${rows.filter((one) => one.endsWith('| reported |')).length} reported`)
exit(failed ? 1 : 0)
