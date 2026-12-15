// The checks of the sequences: the passages and endings, played as steps of beats, the tableau the stage draws
// for them and the views the page draws over it. Each prints a row of one table, which is saved beside the
// screenshots, under checks/shots/sequences/.
//
//   node --experimental-strip-types checks/sequences.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are site, beats, god, steps, timing, heap, placing and middle, all of them unless some are named. timing and
// heap time the page, so they are run while nothing else is at work. placing is read in Node alone: where the
// rig's middle line of sight meets the strip, and where the tableau stands about it.
//
// site plays the core's own small game on the site's page, with ?fixture: its passage with ?passage= and its
// ending with ?ending. Every other part draws a page of its own, made here outside src and taken down again: each
// of the eight beats in a step made up on the spot, the ending of a journey whose look comes late, and Spacetime's
// own ending, the culmination, played plain. No journey of the game names its ending yet, so that page lays it
// into Evolution, beside a stand-in built level that the ending can follow, and the game's words beside it. middle
// reads where the tableau stands in the picture, on that page and on the site's, at a size wider than tall and at a
// phone's upright one: the one unit at the picture's middle, a mass whole, and the words and the counter beside them
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['site', 'beats', 'god', 'steps', 'timing', 'heap', 'placing', 'middle']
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
// A level whose critical mass is the most units the tableau draws, which an ending played from the address carries
const most = (id: string) => ({ ...fixtureLevel, id: id + '-level', play: { ...fixtureLevel.play, stars: [60, 1500] } })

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
    // A mass of the most units the tableau draws, carried in as the level's critical mass: fused, with the one
    // unit after it, and thinned
    journey('fuse-most', [{ ticks: 120, beats: [{ kind: 'fuse' }] }, { ticks: 60, beats: [{ kind: 'one' }] }], { levels: [most('fuse-most')] }),
    journey('thin-most', [{ ticks: 120, beats: [{ kind: 'thin' }] }], { levels: [most('thin-most')] }),
    // The one unit, then pulled back a power at a time, in a look that names the banked strip and in one that
    // names the tube
    journey('banked', [{ ticks: 60, beats: [{ kind: 'one' }] }, { beats: [{ kind: 'pullback', from: 1e-3, to: 1e3 }] }]),
    journey('tube', [{ ticks: 60, beats: [{ kind: 'one' }] }, { beats: [{ kind: 'pullback', from: 1e-3, to: 1e3 }] }]),
  ].map((one) => (one.id === 'slow' || one.id === 'banked' || one.id === 'tube' ? { ...one, ending: { ...one.ending!, look: one.id } } : one)),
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
// comes 800 ms late, the proof look; the one named banked in the proof look, whose strip is banked, as it comes; and
// the one named tube in Splinter's look, whose strip is the tube
const show = new URLSearchParams(location.search).get('show') ?? 'beats'
const late = () => new Promise((done) => setTimeout(done, 800)).then(() => import('../../../../src/core/render/looks/proof.ts'))
const banked = () => import('../../../../src/core/render/looks/proof.ts')
const tube = () => import('../../../../src/games/spacetime/space/splinter/look/look.ts')
const host = createHost({ game: show === 'god' ? godGame : beatsGame, site: 'sequences-check', looks: { slow: late, banked, tube } })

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
      // The map writes where it stands at its own first frame, which may come a frame after the screen turns to it
      await page.until(`Boolean(document.querySelector('${stage}')?.dataset.mapAt)`, 5000).catch(() => {})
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
  // ───── Where the tableau stands, in Node ─────
  if (parts.has('placing')) {
    // The rig as the stage makes it, with no run, posing a camera for a picture wider than tall and for a phone's
    // upright one, over each kind of strip a sequence is drawn on: the flat one, the banked strips of Greenwood's
    // look and the proof look, and Splinter's tube, each laid over the strip a look stands on while no level is in
    // play. Then where its middle line of sight meets the strip, and where the tableau stands about that point
    const { PerspectiveCamera, Scene, Vector3 } = await import('three/webgpu')
    const { rig } = await import('../src/core/render/rig.ts')
    const { strips } = await import('../src/core/render/registry.ts')
    const { eyeOf, meet, reach } = await import('../src/core/render/middle.ts')
    const greenwood = (await import('../src/games/spacetime/space/greenwood/look/look.ts')).default
    // The proof look starts its stars' pictures loading as it is read, and Node has no picture to load them into:
    // one that loads nothing stands in, since only the look's strip is read here
    globalThis.Image ??= class {
      decode() {
        return Promise.resolve()
      }
    }
    const proof = (await import('../src/core/render/looks/proof.ts')).default
    const splinter = (await import('../src/games/spacetime/space/splinter/look/look.ts')).default
    const noStrip = { length: 1, width: 8, walls: [] }
    const shapes = [
      { named: 'flat', shape: strips.flat.shape({ kind: 'flat' }, noStrip, {}) },
      { named: "banked, Greenwood's", shape: strips.banked.shape(greenwood.strip, noStrip, {}) },
      { named: 'banked, the proof look', shape: strips.banked.shape(proof.strip, noStrip, {}) },
      { named: "the tube, Splinter's", shape: strips.tube.shape(splinter.strip, noStrip, {}) },
    ]
    // The plain unit, its foot on the strip and 0.62 tall, so its middle stands 0.31 off the strip; and the most
    // units the tableau draws, which a mass stands as a disc of, 0.42 apart at a spread of 1
    const middle = 0.31
    const box = { min: { x: -0.16, y: 0, z: -0.16 }, max: { x: 0.16, y: 0.62, z: 0.16 } }
    const rim = 0.42 * Math.sqrt(1500 - 1)
    const blank = () => ({ origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() })
    const frame = blank()
    const eye = { at: new Vector3(), right: new Vector3(), up: new Vector3(), ahead: new Vector3(), wide: 0, high: 0 }
    const out = new Float64Array(3)
    const point = new Vector3()
    const ndc = new Vector3()
    // Where a point of the world falls in the picture, in pixels from its centre, right and down
    const offsetOf = (camera, width, height, at) => {
      ndc.copy(at).project(camera)
      return [(ndc.x * width) / 2, (-ndc.y * height) / 2]
    }
    const far = (offset) => Math.hypot(offset[0], offset[1])
    for (const { named, shape } of shapes) {
      for (const [size, width, height] of [
        ['900 by 600', 900, 600],
        ['390 by 844', 390, 844],
      ]) {
        const camera = new PerspectiveCamera(50, width / height, 0.3, 900)
        const play = { tick: 0, alpha: 0, time: 0, pace: 1, count: 0, progress: 0, centre: { s: 0, x: 0, lastS: 0, lastX: 0 }, sight: Infinity, shield: 0, spread: 1, flow: 1, heading: 1, flash: 0, since: () => Infinity }
        const drawer = rig({ camera, scene: new Scene(), play, look: () => ({ shape }) })
        drawer.take({ run: null, sequence: {}, look: null, variant: null, options: { tier: 'full', bands: true, reduceMotion: false, debug: false, measure: false, without: null } })
        drawer.draw({ tick: 0, alpha: 0, stepped: true })
        eyeOf(camera.matrixWorld.elements, camera.projectionMatrix.elements, eye)
        const met = meet(shape, eye, 0, false, frame, out)
        const [s, x] = [out[0], out[1]]
        shape.place(s, x, 0, point)
        const centred = offsetOf(camera, width, height, point)
        const foot = drawer.near
        const numbers = named === 'flat' && width > height ? ' (against 9.96 ahead of the start, the foot 1.04 behind it and 11.0 short of the point)' : ''
        values[`placing ${named} ${size}`] = { s, x, foot }
        row('where the middle line of sight meets the strip', `${named}, ${size}`, `${met ? '' : 'met nothing; '}s ${round(s, 3)}, x ${round(x, 4)}; the picture's foot at s ${round(foot, 3)}, ${round(s - foot, 3)} short of it${numbers}; the point ${round(centred[0], 3)} across and ${round(centred[1], 3)} down of the picture's centre`, met && far(centred) < 0.01 && (numbers === '' || (Math.abs(s - 9.96) < 0.005 && Math.abs(foot + 1.04) < 0.005)))
        // A row's place about the point at a pull back of 0, 1 and 4 powers, and the one unit's middle on the line at
        // each. A row stands its own reach from the middle unit, scaled with the picture, so on a flat stretch of strip
        // the world's step from the point to it is the step at a pull back of 0, scaled by the same 10 to the power
        const rowAt = [1.5, -0.8]
        const steps = []
        const lines = []
        let onLine = true
        for (const powers of [0, 1, 4]) {
          const scale = 10 ** -powers
          meet(shape, eye, middle * scale, false, frame, out)
          const [footS, footX] = [out[0], out[1]]
          shape.frame(footS, footX, frame)
          point.copy(frame.origin).addScaledVector(frame.up, middle * scale)
          const unit = offsetOf(camera, width, height, point)
          shape.place(footS + rowAt[0] * scale, footX + rowAt[1] * scale, 0, point)
          shape.place(s, x, 0, ndc)
          const step = point.sub(ndc).divideScalar(scale)
          steps.push(step.clone())
          lines.push(`${powers} powers: the unit's foot at s ${round(footS, 4)}, x ${round(footX, 4)}, its middle ${round(unit[0], 4)} across and ${round(unit[1], 4)} down; the row's step from the point over the scale (${round(step.x, 3)}, ${round(step.y, 3)}, ${round(step.z, 3)})`)
          onLine = onLine && far(unit) < 0.01
        }
        const steady = steps.every((one) => one.distanceTo(steps[0]) < 1e-3)
        row("the one unit's middle on the line, and a row's place about the point, at a pull back of 0, 1 and 4 powers", `${named}, ${size}`, lines.join('; '), named.startsWith('the tube') ? null : onLine && steady)
        // A mass of 1,500 whole: how far the tableau lets it reach about the middle unit's place, and so how much
        // closer than 0.42 it stands
        meet(shape, eye, middle, false, frame, out)
        shape.frame(out[0], out[1], frame)
        const most = reach(eye, frame, box, 1, false, 32)
        values[`placing ${named} ${size}`].reach = most
        row('a mass of 1,500 whole: how far its rim may reach, and its spacing', `${named}, ${size}`, `the rim may reach ${round(most, 3)} about the middle unit's place, where at 0.42 apart it would reach ${round(rim, 3)}: ${most < rim ? `0.42 closed to ${round((0.42 * most) / rim, 4)}` : 'it stands at 0.42'}`, named.startsWith('the tube') ? null : most > 1)
        // Faults planted: each reading fails where the tableau is placed as it was, or half-mended
        if (named === 'flat') {
          // The unit's foot on the line, and not its middle
          meet(shape, eye, 0, false, frame, out)
          shape.frame(out[0], out[1], frame)
          point.copy(frame.origin).addScaledVector(frame.up, middle)
          const footed = offsetOf(camera, width, height, point)
          // The unit 0.42 ahead of the strip's start and scaled about the start, where the tableau stood it before
          shape.place(0.42, 0, middle, point)
          const before = offsetOf(camera, width, height, point)
          row('planted: the foot on the line, and the unit about the strip\'s start', `${named}, ${size}`, `the foot on the line puts the middle ${round(footed[0], 2)} across and ${round(footed[1], 2)} down; standing 0.42 ahead of the start, ${round(before[0], 2)} across and ${round(before[1], 2)} down: each fails the two pixels`, far(footed) > 2 && far(before) > 2)
        }
        drawer.dispose()
      }
    }
    for (const { shape } of shapes) shape.dispose()
  }

  // ───── Where the tableau stands in the picture ─────
  if (parts.has('middle')) {
    const sizes = [
      ['900 by 600', 900, 600],
      ['390 by 844', 390, 844],
    ]
    const backends = [
      ['webgpu', ''],
      ['webgl', '&webgl'],
    ]
    // How each look's units are found. The plain unit and the proof look's are found by the lean of their colour,
    // its own hue away from grey, so that a unit in shade, or one a pixel or two across and blended with the sky,
    // is still found and the grey at the edge of a word or a frame is not: a pixel leans as the unit does where its
    // colour less its own mean points the way the unit's does, within a cosine of 0.9, and is at least a share as
    // far from grey, 0.35 to seed the search and 0.2 to gather it. The plain sky leans 0.14 of the way, and a white
    // frame none. Greenwood's forester is found by its coat and hood within 45 of their green, as Splinter's checks
    // find it. Each search is seeded tighter, over the whole picture or, in the proof look, whose sky holds blue
    // stars, its middle half, and then gathered in a box about the seed. Splinter's unit, a pale cell on a wall of
    // its own warm colour, is found as what differs from the wall by more than 30 on a channel, the wall's colour
    // read round the edge of a box about the picture's middle
    const finders = {
      plain: { colour: [43, 179, 160], lean: true, seed: 0.35, within: 0.2 },
      proof: { colour: [85, 214, 255], lean: true, seed: 0.35, within: 0.2, middle: true },
      greenwood: { colour: [30, 115, 100], seed: 45, within: 45 },
      splinter: { apart: 30 },
    }
    const lens = await chrome.page()
    await lens.evaluate(`
      window.lean = async (png, colour, share, box) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + png
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0)
        const { data, width, height } = context.getImageData(0, 0, image.width, image.height)
        const [bx0, by0, bx1, by1] = box ?? [0, 0, width, height]
        const mean = (colour[0] + colour[1] + colour[2]) / 3
        const tr = colour[0] - mean, tg = colour[1] - mean, tb = colour[2] - mean
        const own = Math.sqrt(tr * tr + tg * tg + tb * tb)
        let count = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sx = 0, sy = 0
        for (let y = by0; y < by1; y++) {
          for (let x = bx0; x < bx1; x++) {
            const at = (y * width + x) * 4
            const m = (data[at] + data[at + 1] + data[at + 2]) / 3
            const r = data[at] - m, g = data[at + 1] - m, b = data[at + 2] - m
            const far = Math.sqrt(r * r + g * g + b * b)
            if (far < share * own || (r * tr + g * tg + b * tb) / (far * own) < 0.9) continue
            count++
            sx += x
            sy += y
            if (x < x0) x0 = x
            if (x > x1) x1 = x
            if (y < y0) y0 = y
            if (y > y1) y1 = y
          }
        }
        return count ? { count, box: [x0, y0, x1, y1], centroid: [sx / count, sy / count] } : { count: 0 }
      }
      window.apart = async (png, by, box) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + png
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0)
        const { data, width } = context.getImageData(0, 0, image.width, image.height)
        const [bx0, by0, bx1, by1] = box
        const ground = [0, 0, 0]
        let edge = 0
        for (let y = by0; y < by1; y++) {
          for (let x = bx0; x < bx1; x++) {
            if (y !== by0 && y !== by1 - 1 && x !== bx0 && x !== bx1 - 1) continue
            const at = (y * width + x) * 4
            for (let c = 0; c < 3; c++) ground[c] += data[at + c]
            edge++
          }
        }
        for (let c = 0; c < 3; c++) ground[c] /= edge
        let count = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, sx = 0, sy = 0
        for (let y = by0; y < by1; y++) {
          for (let x = bx0; x < bx1; x++) {
            const at = (y * width + x) * 4
            if (Math.abs(data[at] - ground[0]) <= by && Math.abs(data[at + 1] - ground[1]) <= by && Math.abs(data[at + 2] - ground[2]) <= by) continue
            count++
            sx += x
            sy += y
            if (x < x0) x0 = x
            if (x > x1) x1 = x
            if (y < y0) y0 = y
            if (y > y1) y1 = y
          }
        }
        return count ? { count, box: [x0, y0, x1, y1], centroid: [sx / count, sy / count] } : { count: 0 }
      }
    `)
    const search = (picture, finder, tight, box) =>
      finder.lean ? lens.evaluate(`lean(${JSON.stringify(picture)}, ${JSON.stringify(finder.colour)}, ${tight ? finder.seed : finder.within}, ${JSON.stringify(box ?? null)})`) : chrome.find(picture, finder.colour, tight ? finder.seed : finder.within, box)
    // A unit's pixels, and their centre from the picture's centre, each pixel taken at its own centre, right and down
    async function unitIn(picture, named, width, height, room = 70) {
      const finder = finders[named]
      if (finder.apart) {
        const box = [Math.round(width / 2 - room), Math.round(height / 2 - room), Math.round(width / 2 + room), Math.round(height / 2 + room)]
        const found = await lens.evaluate(`apart(${JSON.stringify(picture)}, ${finder.apart}, ${JSON.stringify(box)})`)
        return found.count ? { ...found, off: [found.centroid[0] + 0.5 - width / 2, found.centroid[1] + 0.5 - height / 2] } : found
      }
      const first = await search(picture, finder, true, finder.middle ? [Math.round(width / 4), Math.round(height / 4), Math.round((3 * width) / 4), Math.round((3 * height) / 4)] : undefined)
      if (!first.count) return { count: 0 }
      const [cx, cy] = first.centroid
      const found = await search(picture, finder, false, [Math.max(0, Math.floor(cx - room)), Math.max(0, Math.floor(cy - room)), Math.min(width, Math.ceil(cx + room)), Math.min(height, Math.ceil(cy + room))])
      return found.count ? { ...found, off: [found.centroid[0] + 0.5 - width / 2, found.centroid[1] + 0.5 - height / 2] } : { count: 0 }
    }
    // A mass's pixels over the whole picture
    async function massIn(picture, named, width, height) {
      const found = await search(picture, finders[named], false)
      return found.count ? { ...found, off: [found.centroid[0] + 0.5 - width / 2, found.centroid[1] + 0.5 - height / 2] } : found
    }
    const off = (one) => (one.count ? `${round(one.off[0], 2)} across and ${round(one.off[1], 2)} down, ${one.count} pixels` : 'not found')
    const apart = (one) => (one.count ? Math.hypot(one.off[0], one.off[1]) : Infinity)
    const clear = (one, width, height) => one.count > 0 && one.box[0] > 0 && one.box[1] > 0 && one.box[2] < width - 1 && one.box[3] < height - 1
    // The box of a page element's text, as the page lays it out: left, top, right and bottom
    const textBox = (selector) =>
      `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || e.hidden || !e.textContent) return null; const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return b.width ? [b.left, b.top, b.right, b.bottom].map((v) => Math.round(v * 10) / 10) : null })()`
    const union = (boxes) => {
      const real = boxes.filter(Boolean)
      return real.length ? [Math.min(...real.map((b) => b[0])), Math.min(...real.map((b) => b[1])), Math.max(...real.map((b) => b[2])), Math.max(...real.map((b) => b[3]))] : null
    }
    values.middle = {}
    for (const [size, width, height] of sizes) {
      for (const [backend, flag] of backends) {
        const where = `${size}, ${backend}`
        const tag = `${width}x${height}-${backend}`
        // A hold on this check's page or the site's, its picture saved, and what the page shows
        const take = async (address, tick, name, site = false) => {
          const page = await open(address, { width, height })
          if (site) await siteHeld(page, tick)
          else {
            await held(page)
            await sleep(300)
          }
          const picture = await shot(page, `middle-${name}-${tag}`)
          const got = await read(page)
          const boxes = { counter: union(await Promise.all(['.count-number', '.count-infinity', '.count-mark'].map((one) => page.evaluate(textBox(one))))), words: await page.evaluate(textBox('.beat-words')) }
          await close(page)
          return { picture, got, boxes }
        }
        const beats = (journey, tick, extra = '') => `show=beats&ending=${journey}&at=${round((tick + 0.01) / 60, 5)}${flag}${extra}`
        const seen = {}
        // The one unit, at every hold where it stands alone: the beats one and pullback, the fuse's own end, the one
        // unit in the banked look and pulled back a power there, the small game's ending and the culmination's last
        // step. The proof look's sky is left out where its unit is read, since its stars are of the unit's own blue
        const ones = [
          ['one', beats('one', 150), 150, 'plain'],
          ['pullback', beats('pullback', 1), 1, 'plain'],
          ['pullback', beats('pullback', 15), 15, 'plain'],
          ['pullback', beats('pullback', 30), 30, 'plain'],
          ['pullback', beats('pullback', 36), 36, 'plain'],
          ['fuse-most', beats('fuse-most', 120), 120, 'plain'],
          ['banked', beats('banked', 30, '&without=tiles.sky'), 30, 'proof'],
          ['banked', beats('banked', 90, '&without=tiles.sky'), 90, 'proof'],
          ['site ending', `?fixture&ending&at=1.5${flag}&without=tiles.sky`, 90, 'proof', true],
          ['god', `show=god&ending=evolution&at=29${flag}`, 1740, 'plain'],
        ]
        const clean = await open(`show=god&ending=evolution&at=0.1${flag}`, { width, height })
        await clean.evaluate('localStorage.clear()')
        await close(clean)
        for (const [name, address, tick, finder, site] of ones) {
          const taken = await take(address, tick, `${name.replace(' ', '-')}-${tick}`, site)
          const unit = await unitIn(taken.picture, finder, width, height)
          seen[`${name} ${tick}`] = { unit, boxes: taken.boxes, step: taken.got.sequenceStep, tick: taken.got.sequenceTick }
        }
        const unitRows = Object.entries(seen)
        const pulled = unitRows.filter(([key, one]) => key.startsWith('pullback') && one.unit.count)
        const kept = unitRows.filter(([key]) => !key.startsWith('pullback')).concat(pulled.length ? [pulled[0], pulled.at(-1)] : [])
        row("the one unit's centre at the picture's, at every hold where it stands alone", where, unitRows.map(([key, one]) => `${key}: ${off(one.unit)}`).join('; '), kept.every(([, one]) => apart(one.unit) <= 2) && pulled.length >= 2 && pulled[0][0] === 'pullback 1')
        // A mass of 1,500 whole at the first tick of a fuse and of a thinning; at the fuse's last tick of a mass its
        // centre, beside the one unit's a tick on
        const fuseFirst = await take(beats('fuse-most', 1), 1, 'fuse-most-1')
        const thinFirst = await take(beats('thin-most', 1), 1, 'thin-most-1')
        const fuseLast = await take(beats('fuse-most', 119), 119, 'fuse-most-119')
        const pile = await take(beats('fuse', 119), 119, 'fuse-119')
        const [a, b, c, d] = await Promise.all([fuseFirst, thinFirst, fuseLast, pile].map((one) => massIn(one.picture, 'plain', width, height)))
        values.middle[`${where} masses`] = { fuseFirst: a, thinFirst: b, fuseLast: c, pile: d }
        row('a mass of 1,500 whole at the first tick of a fuse and of a thinning: the box of its pixels clear of the four edges', where, `the fuse at tick 1: box ${JSON.stringify(a.box ?? null)}, ${a.count ?? 0} pixels; the thinning at tick 1: box ${JSON.stringify(b.box ?? null)}, ${b.count ?? 0} pixels; the picture ${width} by ${height}`, clear(a, width, height) && clear(b, width, height))
        row("the fuse's last tick of a mass: its centre within ten pixels of the picture's, beside the one unit's a tick on", where, `1,500 at tick 119: ${off(c)}; the one unit at tick 120: ${off(seen['fuse-most 120'].unit)}; the beats' own fuse of 200 at tick 119: ${off(d)}`, apart(c) <= 10 && apart(d) <= 10)
        // The culmination: its line under the one unit, and the counter beside the mass as the thinning begins
        const god = seen['god 1740']
        const words = god.boxes.words
        row("the culmination's last step: the game's line under the one unit's pixels, touching none", where, `the unit's box ${JSON.stringify(god.unit.box ?? null)}; the line's box ${JSON.stringify(words)}`, Boolean(words && god.unit.count && words[1] > god.unit.box[3]))
        const thinning = await take(`show=god&ending=evolution&at=${round(1.01 / 60, 5)}${flag}`, 1, 'god-thin-1')
        const mass = await massIn(thinning.picture, 'plain', width, height)
        const counter = thinning.boxes.counter
        const reaches = Boolean(counter && mass.count && mass.box[1] <= counter[3] && mass.box[0] <= counter[2] && mass.box[2] >= counter[0])
        values.middle[`${where} thinning`] = { mass, counter }
        row("the culmination's thinning at its first tick: the counter's box and the mass's", where, `the counter ${JSON.stringify(counter)}; the mass ${JSON.stringify(mass.box ?? null)}, ${mass.count ?? 0} pixels, centred ${off(mass)}; the mass ${reaches ? 'reaches' : 'stays clear of'} the counter`, null)
        // The small game's passage shows its mass, the count it carries, and no one unit
        const passage = await take(`?fixture&passage=fixture-far&at=0.75${flag}`, 45, 'site-passage-45', true)
        const carried = await unitIn(passage.picture, 'proof', width, height, 200)
        row("the small game's passage: its mass, centred", where, `${off(carried)}, box ${JSON.stringify(carried.box ?? null)}`, null)
        // The tube: the one unit, and pulled back a power, in Splinter's look, which no sequence of the game is
        // drawn in
        const tubes = []
        // The box is kept inside the frame drawn a power under the size in view, a tenth of 0.42 of the picture's
        // shorter side
        for (const [tick, room] of [
          [30, 40],
          [90, Math.floor(Math.min(width, height) * 0.021) - 1],
        ]) {
          const taken = await take(beats('tube', tick), tick, `tube-${tick}`)
          tubes.push([tick, await unitIn(taken.picture, 'splinter', width, height, room), taken.got.look])
        }
        row('the one unit in the tube, at a pull back of 0 and of one power', where, tubes.map(([tick, one, look]) => `tick ${tick} in look ${look}: ${off(one)}`).join('; '), null)
        values.middle[where] = { seen, tubes, carried }
      }
    }
    // The passage from Splinter to Greenwood, in Greenwood's look: held still, and with motion stilled, at the fuse's
    // end
    {
      const address = (extra = '') => `?passage=greenwood&at=${round(60.01 / 60, 5)}${extra}`
      const first = await open(address(), { width: 900, height: 600 })
      await siteHeld(first, 60)
      const one = await shot(first, 'middle-passage-60-a')
      await sleep(1000)
      const later = await shot(first, 'middle-passage-60-b')
      await close(first)
      const second = await open(address(), { width: 900, height: 600 })
      await siteHeld(second, 60)
      const again = await shot(second, 'middle-passage-60-c')
      await close(second)
      const floor = await chrome.compare(one, again)
      const found = await chrome.compare(one, later)
      row('?at= holds the passage from Splinter to Greenwood: two pictures a second apart', '900 by 600, webgpu, tick 60', `floor (two loads) ${said(floor)}; a second apart ${said(found)}`, floor.mean <= 1 && judge(found, floor) === 'same')
      const stilled = await open(address('&motion=reduce'), { width: 900, height: 600 })
      await siteHeld(stilled, 60)
      const quiet = await shot(stilled, 'middle-passage-60-reduce')
      await close(stilled)
      const [moving, still] = await Promise.all([unitIn(one, 'greenwood', 900, 600), unitIn(quiet, 'greenwood', 900, 600)])
      row("?motion=reduce: the fused unit's centre reads as without it", '900 by 600, webgpu, tick 60', `without ${off(moving)}; with ${off(still)}`, moving.count > 0 && still.count > 0 && Math.hypot(moving.off[0] - still.off[0], moving.off[1] - still.off[1]) <= 0.5)
    }
    await lens.close()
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
