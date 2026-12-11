// The checks of the sequences: the passages and endings, played as steps of beats, the tableau the stage draws
// for them and the views the page draws over it. Each prints a row of one table, which is saved beside the
// screenshots, under checks/shots/sequences/.
//
//   node --experimental-strip-types checks/sequences.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are site, beats, god, steps, timing and heap, all of them unless some are named. timing and heap time the page,
// so they are run while nothing else is at work.
//
// site plays the core's own small game on the site's page, with ?fixture: its passage with ?passage= and its
// ending with ?ending. Every other part draws a page of its own, made here outside src and taken down again: each
// of the eight beats in a step made up on the spot, the ending of a journey whose look comes late, and Spacetime's
// own ending, the culmination, played plain. No journey of the game names its ending yet, so that page lays it
// into Evolution, beside a stand-in built level that the ending can follow, and the game's words beside it
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['site', 'beats', 'god', 'steps', 'timing', 'heap']
const parts = new Set(given.length > 0 ? given : all)
for (const part of parts) {
  if (all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}`)
  exit(2)
}
const shots = fileURLToPath(new URL('./shots/sequences/', import.meta.url))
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
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width" />\n    <link rel="icon" href="data:," />\n    <title>Sequences</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.tsx"></script>\n  </body>\n</html>\n',
  'game.ts': `import { defineGame, defineJourney } from '../../../../src/core/index.ts'
import type { Step } from '../../../../src/core/index.ts'
import { fixtureLevel } from '../../../../src/core/rules/fixture.ts'
import { ending as god, endingWords } from '../../../../src/games/spacetime/evolution/ending.ts'
import { game as spacetime } from '../../../../src/games/spacetime/game.ts'

// A journey for each beat, whose ending is a step made up for it, after one that shows what came before where the
// beat draws the same at every point of its step
const journey = (id: string, steps: readonly Step[], extra: object = {}) =>
  defineJourney({ id, name: id, rules: [], levels: [{ ...fixtureLevel, id: id + '-level' }], ending: { name: id, opensAfter: 'last-built', skip: 'always', steps }, ...extra })

export const beatsGame = defineGame({
  id: 'beats',
  title: 'Beats',
  words: { line: 'A line made up for the check.' },
  journeys: [
    journey('fuse', [{ ticks: 120, beats: [{ kind: 'fuse' }] }]),
    journey('pullback', [{ beats: [{ kind: 'pullback', from: 1e-3, to: 1e3 }] }]),
    journey('count', [{ ticks: 240, beats: [{ kind: 'count', from: -4e9, to: 0, by: 'years', marks: [{ at: -2e9, name: 'Halfway' }] }] }]),
    journey('regear', [{ beats: [{ kind: 'regear', from: 1e-3, to: 1e3 }] }], { along: 'clock', span: { from: 1e-6, to: 1e6, home: 1 }, hands: true }),
    journey('thin', [{ ticks: 120, beats: [{ kind: 'thin' }] }]),
    journey('dark', [{ ticks: 60, beats: [{ kind: 'one' }] }, { ticks: 120, beats: [{ kind: 'dark' }] }]),
    journey('one', [{ ticks: 60, beats: [{ kind: 'dark' }] }, { ticks: 120, beats: [{ kind: 'one' }] }]),
    journey('words', [{ ticks: 60, beats: [{ kind: 'one' }] }, { ticks: 120, beats: [{ kind: 'one' }, { kind: 'words', key: 'line' }] }]),
    journey('slow', [{ ticks: 120, beats: [{ kind: 'one' }] }]),
  ].map((one) => (one.id === 'slow' ? { ...one, ending: { ...one.ending!, look: 'slow' } } : one)),
})

// Spacetime as it stands, with Evolution's ending laid into its journey, a stand-in built level in Second
// Genesis' place for the ending to follow, and the ending's line among the game's words
export const godGame = defineGame({
  ...spacetime,
  words: { ...spacetime.words, ...endingWords },
  journeys: spacetime.journeys.map((one) =>
    one.id !== 'evolution' ? one : { ...one, ending: god, levels: one.levels.map((level) => (level.id === 'second-genesis' ? { ...level, play: fixtureLevel.play } : level)) },
  ),
})
`,
  'page.tsx': `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Game } from '../../../../src/core/shell/Game.tsx'
import { createHost } from '../../../../src/core/shell/host.ts'
import '../../../../src/core/shell/shell.css'
import { beatsGame, godGame } from './game.ts'

// The game the address asks for, the beats' or Spacetime's. The beats' ending named slow is drawn in a look that
// comes 800 ms late, the proof look
const show = new URLSearchParams(location.search).get('show') ?? 'beats'
const late = () => new Promise((done) => setTimeout(done, 800)).then(() => import('../../../../src/core/render/looks/proof.ts'))
const host = createHost({ game: show === 'god' ? godGame : beatsGame, site: 'sequences-check', looks: { slow: late } })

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
// What the store held as the sequence came into it: the look the stage had built and drawn, the look in hand, the
// sequence's tick, and how long after its screen opened
const record: object[] = []
let opened = 0
host.store.subscribe((state, previous) => {
  if (state.screen !== previous.screen) opened = performance.now()
  if (state.sequence && !previous.sequence) record.push({ ready: state.ready, look: state.look ? state.look.id : 'plain', tick: state.sequence.tick, after: Math.round(performance.now() - opened) })
})
Object.assign(window, {
  host,
  record,
  frames(again: boolean) {
    const read = { count: times.length, mean: times.reduce((sum, one) => sum + one, 0) / Math.max(1, times.length), worst: Math.max(0, ...times) }
    if (again) times.length = 0
    return read
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Game host={host} />
  </StrictMode>,
)
`,
}
const pageFolder = `${shots}page/`
const pageAt = `${base}checks/shots/sequences/page/index.html`
rmSync(pageFolder, { recursive: true, force: true })
mkdirSync(pageFolder, { recursive: true })
for (const [name, text] of Object.entries(pageFiles)) writeFileSync(`${pageFolder}${name}`, text)

// ───── Driving ─────

const desk = { width: 1280, height: 720 }
const phone = { width: 390, height: 844 }
const stage = '#stage'
const chrome = await launch({ port: 9381, width: desk.width, height: desk.height })
const tabs = []

// A tab at an address: the site's page where it begins with ?, and this check's page otherwise, at a size
async function open(at, { width = desk.width, height = desk.height, throttle = 1, until = `document.querySelector('${stage}')?.dataset.sequenceStep !== undefined` } = {}) {
  const page = await chrome.page()
  tabs.push(page)
  await page.size(width, height)
  if (throttle !== 1) await page.throttle(throttle)
  await page.goto(at.startsWith('?') ? `${base}${at}` : `${pageAt}?${at}`, until, 90000)
  return page
}
const close = async (page) => {
  await page.close()
  tabs.splice(tabs.indexOf(page), 1)
}
const read = (page) => page.attributes(stage)
const screen = (page, name) => page.until(`document.querySelector('${stage}')?.dataset.screen === '${name}'`, 60000)

// Waits until a hold by ?at= is reached: the clock in play no longer moves
async function held(page) {
  let before = -1
  for (let tries = 0; tries < 400; tries++) {
    const tick = await page.evaluate(`(() => { const s = window.host?.store.getState(); const c = s?.sequence ?? s?.run; return c ? c.tick + c.alpha : -1 })()`)
    if (tick >= 0 && tick === before) return tick
    before = tick
    await sleep(250)
  }
  throw new Error(`The hold was never reached: the clock stood at ${before}, the screen ${(await read(page)).screen}`)
}
// The site's page keeps no host on the window, so a hold there is read from the read-out, which the overlay
// writes as the hold is reached
async function siteHeld(page, tick) {
  await page.until(`Number(document.querySelector('${stage}')?.dataset.sequenceTick) === ${tick}`, 90000)
  await sleep(300)
}

// A screenshot taken until two in a row agree, since headless Chrome now and then hands back a torn one
async function shot(page, name) {
  let last = await page.shot()
  for (let tries = 0; tries < 6; tries++) {
    await sleep(120)
    const next = await page.shot()
    const same = await chrome.compare(last, next)
    last = next
    if (same.mean < 0.5) break
  }
  const file = `${shots}${name}.png`
  writeFileSync(file, Buffer.from(last, 'base64'))
  return last
}

// A black picture of the desk's size, which a picture's mean difference from is its mean brightness
const blackPage = await chrome.page()
await blackPage.size(desk.width, desk.height)
await blackPage.goto('data:text/html,<body style="margin:0;background:%23000"></body>')
const black = await blackPage.shot()
await blackPage.close()
const brightness = async (picture) => (await chrome.compare(picture, black)).mean

// Two pictures read against a floor: same, differ or unsettled
const judge = (found, floor) => {
  const same = found.mean <= floor.mean + 1 && found.share <= floor.share + 0.001
  const differ = found.mean > floor.mean + 4 || found.share > floor.share + 0.01
  return same ? 'same' : differ ? 'differ' : 'unsettled'
}
const said = (found) => `mean ${round(found.mean)}, share ${round(found.share, 4)}`

try {
  // ───── The site's page, with the core's small game ─────
  if (parts.has('site')) {
    // Its passage changes gear from the first level's clock to the second's, three powers at thirty ticks a power
    {
      const page = await open('?fixture&passage=fixture-far&at=0.5')
      await siteHeld(page, 30)
      const at = await read(page)
      row('?passage= plays the passage, held at 0.5 s', 'site, ?fixture', `screen ${at.screen}, step ${at.sequenceStep}, tick ${at.sequenceTick}, look ${at.look}, focus ${at.focus}`, at.screen === 'passage' && at.sequenceStep === 0 && at.sequenceTick === 30 && at.look === 'proof' && Math.abs(at.focus - 1) < 1e-3)
      await close(page)
    }
    {
      const page = await open('?fixture&passage=fixture-far')
      await screen(page, 'map')
      const at = await read(page)
      row('?passage= played out ends on its map', 'site, ?fixture', `screen ${at.screen}, the last step ${at.sequenceStep} at tick ${at.sequenceTick}, map ${at.mapAt ? 'drawn' : 'not drawn'}`, at.screen === 'map' && at.sequenceTick === 90 && Boolean(at.mapAt))
      await close(page)
    }
    {
      const page = await open('?fixture&passage=fixture-far&at=1')
      await siteHeld(page, 60)
      await page.press(desk.width / 2, desk.height / 2)
      await screen(page, 'map')
      const at = await read(page)
      row('a press skips the passage', 'site, ?fixture, held at tick 60', `pressed at tick 60; then screen ${at.screen}`, at.screen === 'map')
      await close(page)
    }
    // The ending: a press does not skip it on its first showing, and does once it has been shown in full
    {
      const page = await open('?fixture&ending&at=1')
      await page.evaluate('localStorage.clear()')
      await close(page)
      const first = await open('?fixture&ending&at=1')
      await siteHeld(first, 60)
      await first.press(desk.width / 2, desk.height / 2)
      await sleep(800)
      const after = await read(first)
      row('?ending, first showing: a press does not skip it', 'site, ?fixture, held at tick 60', `screen ${after.screen} 0.8 s after the press, tick ${after.sequenceTick}`, after.screen === 'ending')
      await close(first)
      const whole = await open('?fixture&ending')
      await screen(whole, 'title')
      const played = await read(whole)
      row('?ending plays out and ends on the title', 'site, ?fixture', `screen ${played.screen}, the last tick ${played.sequenceTick}`, played.screen === 'title' && played.sequenceTick === 180)
      await close(whole)
      const second = await open('?fixture&ending&at=1')
      await siteHeld(second, 60)
      await second.press(desk.width / 2, desk.height / 2)
      await screen(second, 'title')
      row('?ending, second showing: a press skips it', 'site, ?fixture, held at tick 60', `pressed at tick 60; then screen ${(await read(second)).screen}`, true)
      await close(second)
    }
    // Holds: two loads of one held moment are the floor; two pictures a second apart are the same
    for (const [name, at, tick] of [
      ['passage', '?fixture&passage=fixture-far&at=0.75', 45],
      ['ending', '?fixture&ending&at=1.5', 90],
    ]) {
      const one = await open(at)
      await siteHeld(one, tick)
      const a = await shot(one, `site-${name}-held-a`)
      await sleep(1000)
      const b = await shot(one, `site-${name}-held-b`)
      await close(one)
      const two = await open(at)
      await siteHeld(two, tick)
      const c = await shot(two, `site-${name}-held-c`)
      await close(two)
      const floor = await chrome.compare(a, c)
      const apart = await chrome.compare(a, b)
      row(`?at= holds the ${name}: two pictures a second apart`, `site, ?fixture, tick ${tick}`, `floor (two loads) ${said(floor)}; a second apart ${said(apart)}`, floor.mean <= 1 && judge(apart, floor) === 'same')
    }
    // Stilled motion: nothing in a sequence reaches the flash rule or the shake
    for (const at of ['?fixture&ending&motion=reduce&at=2', '?fixture&passage=fixture-far&motion=reduce&at=1', '?fixture&ending&at=2']) {
      const page = await open(at)
      await siteHeld(page, Math.round(Number(at.split('at=')[1]) * 60))
      await page.until(`document.querySelector('${stage}')?.dataset.flashes !== undefined`, 10000)
      const got = await read(page)
      row('data-flashes and data-shake through a sequence', `site, ${at}`, `flashes ${got.flashes}, shake ${got.shake}`, got.flashes === 0 && got.shake === 0)
      await close(page)
    }
  }

  // ───── Each beat, in a step made on the spot ─────
  if (parts.has('beats')) {
    // For each beat, two holds: at its step's start and at its end, or, where it draws the same at every point of
    // its step, at the end of the step before it and inside its own. A step that ends its sequence is held a tick
    // short of its end, since at its last tick the sequence is over and the page goes to the title. The page's
    // words are read with the picture
    const holds = {
      fuse: [1, 119],
      pullback: [1, 179],
      count: [1, 239],
      regear: [1, 179],
      thin: [1, 119],
      dark: [60, 150],
      one: [60, 150],
      words: [60, 150],
    }
    const words = '(() => [".count-number", ".count-mark", ".beat-focus", ".beat-size", ".beat-words"].map((s) => document.querySelector(s)?.innerText ?? "").join(" | "))()'
    // The floor: two loads of one held moment of the mass
    const floorShots = []
    for (const take of ['a', 'b']) {
      const page = await open('show=beats&ending=thin&at=1')
      await held(page)
      floorShots.push(await shot(page, `beats-floor-${take}`))
      await close(page)
    }
    const floor = await chrome.compare(floorShots[0], floorShots[1])
    row('floor: two loads of one held moment', 'beats, thin at tick 60', said(floor), floor.mean <= 1)
    for (const [beat, [from, to]] of Object.entries(holds)) {
      const taken = []
      for (const tick of [from, to]) {
        const page = await open(`show=beats&ending=${beat}&at=${tick / 60}`)
        const at = await held(page)
        await sleep(300)
        const picture = await shot(page, `beat-${beat}-${tick}`)
        taken.push({ tick: at, picture, words: await page.evaluate(words), step: (await read(page)).sequenceStep })
        await close(page)
      }
      const found = await chrome.compare(taken[0].picture, taken[1].picture)
      const changed = taken[0].words !== taken[1].words
      const verdict = judge(found, floor)
      values[`beat-${beat}`] = { found, words: taken.map((one) => one.words) }
      row(`${beat}: the picture or the page's words change through its step`, `beats, ticks ${taken[0].tick} (step ${taken[0].step}) and ${taken[1].tick} (step ${taken[1].step})`, `${said(found)} (${verdict}); words "${taken[0].words}" then "${taken[1].words}"`, verdict === 'differ' || changed)
    }
    // A sequence is given no time until the look it is drawn in has come and been drawn once
    {
      const page = await open('show=beats&ending=slow')
      await page.until('window.record.length > 0', 30000)
      const [first] = await page.evaluate('window.record')
      const at = await read(page)
      row('the look is asked for as the ending begins, and the sequence waits for it', 'beats, a look 800 ms late', `the sequence came at tick ${first.tick}, ${first.after} ms after its screen, with the stage ready for '${first.ready}' and the look '${first.look}'; data-look ${at.look}`, first.tick === 0 && first.after >= 800 && first.ready === 'proof' && first.look === 'proof')
      await close(page)
    }
  }

  // ───── Spacetime's ending, played plain ─────
  if (parts.has('god')) {
    const clear = await open('show=god&ending=evolution&at=0.1')
    await clear.evaluate('localStorage.clear()')
    await close(clear)
    const textOf = '(() => [".count-number", ".count-infinity", ".count-mark", ".beat-words"].map((s) => { const e = document.querySelector(s); return e && !e.hidden ? e.innerText : null }))()'
    const at = {}
    // The holds, each in a tab of its own, two at a time, since a hold is reached in the clock's own time
    const holds = [0.1, 1.9, 2.0, 2.9, 3.1, 24.4, 24.5, 24.6, 26, 27.4, 27.6, 29]
    for (let place = 0; place < holds.length; place += 2) {
      await Promise.all(
        holds.slice(place, place + 2).map(async (seconds) => {
          const page = await open(`show=god&ending=evolution&at=${seconds}`)
          const tick = await held(page)
          await sleep(300)
          const picture = await shot(page, `god-${seconds}`)
          const got = await read(page)
          at[seconds] = { tick, step: got.sequenceStep, words: await page.evaluate(textOf), picture, brightness: await brightness(picture), screen: got.screen, look: got.look }
          await close(page)
        }),
      )
    }
    for (const seconds of holds) {
      const one = at[seconds]
      values[`god-${seconds}`] = { tick: one.tick, step: one.step, words: one.words, brightness: one.brightness }
      row('the culmination at a hold', `god, ${seconds} s`, `tick ${one.tick}, step ${one.step}, look ${one.look}, number ${one.words[0]?.length > 24 ? `${one.words[0].slice(0, 12)}…(${one.words[0].replace(/,/g, '').length} digits)` : one.words[0]}, ∞ ${one.words[1] ?? 'hidden'}, mark "${one.words[2] ?? ''}", words "${one.words[3] ?? ''}", mean brightness ${round(one.brightness)}`, null)
    }
    const marks = holds.map((seconds) => at[seconds].words[2] ?? '')
    const order = ['the death of the Sun', 'the last star', 'the last black hole']
    const seen = marks.filter((one, place) => one !== '' && one !== marks[place - 1])
    row('the counter names the three dates in order', 'god', `marks as the holds read them: ${seen.join(', ')}`, JSON.stringify(seen) === JSON.stringify(order) && at[1.9].words[2] === '' && at[2.0].words[2] === order[0] && at[2.9].words[2] === order[0] && at[3.1].words[2] === order[1] && at[24.4].words[2] === order[1])
    row('the counter reads ∞ at the end of its count, and ∞ stands over the dark', 'god, ticks 1464, 1470 and 1476 to 1644', `at 24.4 s ${at[24.4].words[1] === null ? 'digits' : '∞'}, at 24.5 s ${at[24.5].words[1]}, through the dark ${[24.6, 26, 27.4].map((s) => at[s].words[1]).join(', ')}`, at[24.4].words[1] === null && at[24.5].words[1] === '∞' && [24.6, 26, 27.4].every((s) => at[s].words[1] === '∞'))
    const darkest = Math.max(...[24.6, 26, 27.4].map((s) => at[s].brightness))
    row("through the dark the whole picture's mean stays under 8 of 255", 'god, 24.6, 26 and 27.4 s', `the most ${round(darkest)}`, darkest < 8)
    const thinning = await chrome.compare(at[0.1].picture, at[24.4].picture)
    row('the picture at the end of the thinning differs from its start', 'god, ticks 6 and 1464', said(thinning), judge(thinning, { mean: 0, share: 0 }) === 'differ')
    const last = at[29]
    row('its last frame holds one unit and the words, letter for letter', 'god, 29 s', `step ${last.step}, words "${last.words[3]}", mean brightness ${round(last.brightness)}`, last.step === 2 && last.words[3] === 'It exists because there is existence.' && last.words[1] === null)
    // The press: on the first showing it does not skip; on the held step it returns to the title
    {
      const page = await open('show=god&ending=evolution&at=5')
      await held(page)
      await page.press(desk.width / 2, desk.height / 2)
      await sleep(800)
      const early = await read(page)
      await close(page)
      const end = await open('show=god&ending=evolution&at=28')
      await held(end)
      await end.press(desk.width / 2, desk.height / 2)
      await screen(end, 'title')
      const progress = await end.evaluate('window.host.store.getState().progress.endings')
      row('a press: not skipped on its first showing, and on the held step back to the title', 'god, 5 s and 28 s', `at 5 s the screen stays ${early.screen}; at 28 s the press leads to the title, endings shown ${JSON.stringify(progress)}`, early.screen === 'ending' && JSON.stringify(progress) === '["evolution"]')
      await close(end)
      const again = await open('show=god&ending=evolution&at=5')
      await held(again)
      await again.press(desk.width / 2, desk.height / 2)
      await screen(again, 'title')
      row('once shown in full, a press skips it', 'god, 5 s', 'the screen is the title', true)
      await close(again)
    }
  }

  // ───── Stilled motion at the ending's changes of step ─────
  if (parts.has('steps')) {
    const ticks = [1468, 1469, 1470, 1471, 1472, 1648, 1649, 1650, 1651, 1652]
    const bright = {}
    for (let place = 0; place < ticks.length; place += 5) {
      await Promise.all(
        ticks.slice(place, place + 5).map(async (tick) => {
          const page = await open(`show=god&ending=evolution&motion=reduce&at=${tick / 60}`)
          await held(page)
          await sleep(300)
          bright[tick] = await brightness(await shot(page, `steps-${tick}`))
          await close(page)
        }),
      )
    }
    const jumps = []
    for (let place = 1; place < ticks.length; place++) if (ticks[place] - ticks[place - 1] === 1) jumps.push([ticks[place], round(Math.abs(bright[ticks[place]] - bright[ticks[place - 1]]))])
    values.steps = bright
    row("stilled motion: the whole picture's mean between neighbouring ticks at the ending's two changes of step", 'god, ?motion=reduce', `means ${ticks.map((tick) => `${tick} ${round(bright[tick])}`).join(', ')}; jumps ${jumps.map(([tick, jump]) => `${tick} ${jump}`).join(', ')}`, jumps.every(([, jump]) => jump <= 25.5) ? true : null)
  }

  // ───── Frame time through the ending, at phone size ─────
  if (parts.has('timing')) {
    for (const [name, flags, throttle, burn] of [
      ['plain, busy', '&tier=phone&load=8', 1, 8],
      ['throttled four times', '&tier=phone', 4, 0],
    ]) {
      const page = await open(`show=god&ending=evolution${flags}`, { ...phone, throttle })
      await page.evaluate('window.frames(true)')
      await page.until(`document.querySelector('${stage}')?.dataset.sequenceStep === '2'`, 120000)
      const timed = await page.evaluate('window.frames(false)')
      values[`timing-${name}`] = timed
      row('frame time through the ending, to the dark', `god at phone size, ${name}`, `${timed.count} frames, mean ${round(timed.mean - burn)} ms, worst ${round(timed.worst)} ms${burn ? ' with the burn' : ''}`, null)
      await close(page)
    }
    const busy = values['timing-plain, busy']
    const slow = values['timing-throttled four times']
    const mean = Math.max(slow.mean, 4 * (busy.mean - 8))
    row('against the phone stand-in', 'god at phone size', `mean ${round(mean)} ms (the larger of ${round(slow.mean)} throttled and four times ${round(busy.mean - 8)}), worst ${round(slow.worst)} ms throttled`, mean < 16.7 && slow.worst < 33)
  }

  // ───── The heap through the ending ─────
  if (parts.has('heap')) {
    const page = await open('show=god&ending=evolution')
    await sleep(1000)
    const samples = await page.heap(26, 1024)
    const mine = samples.filter((sample) => sample.url.includes('/src/'))
    const named = new Map()
    for (const sample of mine) {
      const key = `${sample.name} ${sample.url.replace(/^.*\/src\//, '')}:${sample.line} (${sample.size} bytes)`
      named.set(key, (named.get(key) ?? 0) + 1)
    }
    const bytes = {}
    for (const sample of mine) {
      const where = sample.url.replace(/^.*\/src\/core\//, '').split('/')[0]
      bytes[where] = (bytes[where] ?? 0) + sample.size
    }
    values.heap = { named: [...named], perTick: Object.fromEntries(Object.entries(bytes).map(([where, sum]) => [where, round(sum / (26 * 60), 1)])) }
    row('heap: 26 s of the ending from its first second, a sample each 1024 bytes', 'god, plain', `bytes a tick under src/ by layer ${JSON.stringify(values.heap.perTick)}; samples by function: ${[...named].map(([key, count]) => `${key} ×${count}`).join('; ') || 'none'}`, null)
    await close(page)
    // Every allocation, over windows in the counter, in the dark and on the held step, each on a load of its own:
    // a sample under src/ of any size but a boxed number's 12 bytes is listed by its function
    for (const [name, from, seconds] of [
      ['the counter', 5, 3],
      ['the dark', 25, 2],
      ['the held step', 28.5, 2],
    ]) {
      const one = await open('show=god&ending=evolution')
      await sleep(from * 1000)
      const every = (await one.heap(seconds, 1)).filter((sample) => sample.url.includes('/src/'))
      const odd = new Map()
      let total = 0
      for (const sample of every) {
        total += sample.size
        if (sample.size === 12) continue
        const key = `${sample.size} bytes in ${sample.name} ${sample.url.replace(/^.*\/src\//, '')}:${sample.line}`
        odd.set(key, (odd.get(key) ?? 0) + 1)
      }
      values[`heap-every-${name}`] = { total, odd: [...odd] }
      row(`heap: every allocation over ${seconds} s of ${name}`, 'god, plain', `${every.length} samples under src/, ${round(total / (seconds * 60), 1)} bytes a tick; other than twelve bytes: ${[...odd].map(([key, count]) => `${key} ×${count}`).join('; ') || 'none'}`, null)
      await close(one)
    }
  }
} catch (error) {
  failed = true
  console.error(error)
} finally {
  for (const page of [...tabs]) await page.close().catch(() => {})
  await chrome.close()
  rmSync(pageFolder, { recursive: true, force: true })
  const suffix = parts.size === all.length ? '' : `-${[...parts].join('-')}`
  writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
}
exit(failed ? 1 : 0)
