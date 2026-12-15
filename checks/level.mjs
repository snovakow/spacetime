// The checks of a level from its card to its result: Greenwood's card, its run, its pause, its result and Retry,
// its sound, its first-time hint and its progress bar, on the page, against the same runs played here in Node.
// Each prints a row of one table, which is saved beside the screenshots.
//
//   node --experimental-strip-types checks/level.mjs [base] [part ...]
//
// The base is the address of a server of the page, http://localhost:5300/ unless given. The parts are screens,
// reload, sound, pause, turn, worst, hint and retry, all of them unless some are named, and profile, run only
// where it is named. A part that reads what is saved begins with the page's storage emptied. Times are read one
// tab at a time, and mean nothing while anything else is at work on the machine
import { mkdirSync, writeFileSync } from 'node:fs'
import process, { argv } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createRun, emptyProgress, record as recorded, startOf, tickLength, writeProgress } from '../src/core/index.ts'
import { courseLength } from '../src/core/rules/phases/advance.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const parts = new Set(given.length > 0 ? given : ['screens', 'reload', 'sound', 'pause', 'turn', 'worst', 'hint', 'retry'])
const shots = fileURLToPath(new URL('./shots/level/', import.meta.url))
mkdirSync(shots, { recursive: true })

const backends = [
  ['webgpu', ''],
  ['webgl', '&webgl'],
]
const rows = []
const values = {}
const row = (check, backend, numbers, pass) => {
  rows.push(`| ${check} | ${backend} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

// The rules here, as the page plays them: Greenwood on a seed, steered by the pilot, by the worst-seeking pilot,
// or by nobody, to its result
const level = game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === 'greenwood')
function played(options) {
  const run = createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, ...options })
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  return run.result
}
const turnShare = level.play.turn.at / courseLength(level.play)

// What a page keeps from its very start, set before any of its own script runs: every audio context made, with
// when; the first press; each change of the screen, the result, the sound and the progress bar's mark of the
// mass, with when; and every frame's callbacks timed from outside the game
const watcher = `{
  window.kept = { audio: [], presses: [], screens: [], results: [], sounds: [], marks: [] }
  const Real = window.AudioContext
  if (Real) window.AudioContext = class extends Real { constructor(...given) { super(...given); window.kept.audio.push(performance.now()) } }
  for (const press of ['pointerdown', 'keydown']) window.addEventListener(press, () => window.kept.presses.push(performance.now()), true)
  window.spans = new Float64Array(3 * 65536)
  window.spanCount = 0
  const ask = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (callback) => ask((now) => {
    const begun = performance.now()
    callback(now)
    if (window.spanCount < 65536) { window.spans[3 * window.spanCount] = now; window.spans[3 * window.spanCount + 1] = begun; window.spans[3 * window.spanCount + 2] = performance.now() - begun; window.spanCount++ }
  })
  new MutationObserver((changes) => {
    const at = performance.now()
    for (const change of changes) {
      const target = change.target
      if (target.id === 'stage') {
        const value = target.getAttribute(change.attributeName)
        if (change.attributeName === 'data-screen') window.kept.screens.push([at, value])
        if (change.attributeName === 'data-result' && value) window.kept.results.push([at, value])
        if (change.attributeName === 'data-sound') window.kept.sounds.push([at, value])
      } else if (target.classList?.contains('course-mass')) window.kept.marks.push([at, target.style.left])
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-screen', 'data-result', 'data-sound', 'style'] })
}`
const kept = (page) => page.evaluate('window.kept')
const spansOf = async (page) => page.evaluate('Array.from(window.spans.subarray(0, 3 * window.spanCount))')

// Chrome's profile is kept where the environment names, or beside the system's other temporary files
const chrome = await launch({ port: 9347, ...(process.env.DRIVE_PROFILE ? { profile: process.env.DRIVE_PROFILE } : {}) })
async function tab() {
  const page = await chrome.page()
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: watcher })
  return page
}
const screenIs = (screen) => `document.querySelector("#stage")?.dataset.screen === ${JSON.stringify(screen)}`
const hasResult = 'document.querySelector("#stage")?.dataset.result'
// The middle of an element of the page, to press it as a player does
const middleOf = (page, selector) =>
  page.evaluate(`(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`)
async function pressOn(page, selector) {
  await page.until(`document.querySelector(${JSON.stringify(selector)})`, 30000)
  const [x, y] = await middleOf(page, selector)
  const before = await page.evaluate('performance.now()')
  await page.press(x, y)
  // When the press went down, as the page heard it, or before the press where the page keeps no record
  return page.evaluate(`window.kept?.presses.findLast((at) => at >= ${before}) ?? ${before}`)
}
// Greenwood stands after Splinter in Space, so on a device that has never played its card is locked. A check that
// starts it from its card first hands the page a save in which Splinter is finished on one star and carries
// nothing on, made by the core's own functions, so that Greenwood is open and starts as it does from nothing
const unlocked = writeProgress(recorded(emptyProgress, 'space', 'splinter', { finished: true, count: 1, stars: 1, ticks: 1, progress: 1 }, {}))
// Loads an address with the page's storage emptied first, as a device that has never played, or with nothing in
// it but a save handed over
async function fresh(page, query, saved = null) {
  await page.goto(base)
  await page.evaluate('localStorage.clear()')
  if (saved !== null) await page.evaluate(`localStorage.setItem("spacetime:spacetime:progress", ${JSON.stringify(saved)})`)
  await page.goto(`${base}?${query}`, 'document.querySelector("#stage")?.dataset.screen')
}
const logged = (page) => page.log.filter((line) => /^(exception|log error|error)/.test(line) && !/favicon|404/.test(line))
const starsOn = (page, selector) => page.evaluate(`document.querySelectorAll(${JSON.stringify(`${selector} .star.won`)}).length`)
const textOf = (page, selector) => page.evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`)

try {
  if (parts.has('screens')) {
    // From the card to play, to a loss, and to play again by Retry: the screens in order, and how soon each
    // came. The run nobody steers is lost on the middle line
    const expected = played({ pilot: false })
    for (const [backend, flag] of backends) {
      const page = await tab()
      await fresh(page, `level=greenwood&seed=1${flag}`, unlocked)
      await page.until(screenIs('card'))
      await sleep(300)
      await page.shot(`${shots}card-${backend}.png`)
      const startedAt = await pressOn(page, '.card .start')
      await page.until(hasResult, 120000)
      await page.until(screenIs('result'), 5000)
      await sleep(300)
      await page.shot(`${shots}lost-${backend}.png`)
      const along = await textOf(page, '.result-along')
      const read = await page.attributes()
      const retriedAt = await pressOn(page, '.result .retry')
      await page.until(screenIs('playing'), 5000)
      // The run is moving once the progress bar's mark of the mass has left its start
      await page.until('window.kept.marks.some(([at, left]) => at > window.kept.presses.at(-1) && left !== "0%")', 10000)
      const record = await kept(page)
      const after = (at) => record.screens.filter(([when]) => when >= at)
      // A screen written twice in a row is one screen: the read-out writes every value again whenever the stage's
      // wrapper is attached, which React's checks in development do twice
      const order = record.screens.map(([, screen]) => screen).filter((screen, place, all) => place === 0 || all[place - 1] !== screen)
      const toPlaying = after(retriedAt).find(([, screen]) => screen === 'playing')
      const moving = record.marks.find(([when, left]) => when > retriedAt && left !== '0%')
      const firstPlaying = after(startedAt).find(([, screen]) => screen === 'playing')
      values[`screens-${backend}`] = { order, read, along, startedAt, retriedAt, record: { screens: record.screens, results: record.results } }
      row(
        'data-screen from the card to play, to a loss, and to play again by Retry',
        backend,
        `the screens in order ${order.join(', ')}; play ${round(firstPlaying[0] - startedAt, 1)} ms after the card's press; data-result ${JSON.stringify(read.result)} against the rules' ${JSON.stringify({ finished: expected.finished, count: expected.count, stars: expected.stars, ticks: expected.ticks })}; on the result "${along}"; play again ${round(toPlaying[0] - retriedAt, 1)} ms after Retry's press, the run moving ${round(moving[0] - retriedAt, 1)} ms after it${logged(page).length > 0 ? `; logged: ${logged(page).join(' / ')}` : ''}`,
        order.join(',').startsWith('card,playing,result,playing') && toPlaying[0] - retriedAt < 1000 && moving[0] - retriedAt < 1000 && read.result.ticks === expected.ticks && logged(page).length === 0,
      )
      await page.close()
    }
  }

  if (parts.has('reload')) {
    // A pilot's finish, then a reload onto the card: the same stars and best count. Then a finish at critical
    // mass, which wins three stars and a higher best, and a reload again: the card keeps the most of each. The
    // pilot's run ends where the course does, on the tick the rules end it on
    const page = await tab()
    const pilot = played({ pilot: true })
    const critical = played({ pilot: true, mass: level.play.stars[1] })
    await fresh(page, 'level=greenwood&pilot&seed=1')
    const runs = []
    for (const { name, query, expected } of [
      { name: 'the pilot', query: 'level=greenwood&pilot&seed=1', expected: pilot },
      { name: `the pilot from critical mass, ${level.play.stars[1]}`, query: `level=greenwood&pilot&seed=1&mass=${level.play.stars[1]}`, expected: critical },
    ]) {
      if (runs.length > 0) await page.goto(`${base}?${query}`, 'document.querySelector("#stage")?.dataset.screen')
      await page.until(hasResult, 150000)
      await page.until(screenIs('result'), 5000)
      await sleep(300)
      await page.shot(`${shots}result-${runs.length}.png`)
      const read = await page.attributes()
      const shown = { stars: await starsOn(page, '.result'), count: await textOf(page, '.result-count'), best: await textOf(page, '.result-best') }
      const mark = await page.evaluate('document.querySelector(".course-mass")?.style.left ?? null')
      const saved = await page.evaluate('localStorage.getItem("spacetime:spacetime:progress")')
      await page.goto(`${base}?level=greenwood`, 'document.querySelector("#stage")?.dataset.screen')
      await page.until(screenIs('card'))
      await sleep(300)
      await page.shot(`${shots}card-after-${runs.length}.png`)
      const card = { stars: await starsOn(page, '.card'), best: await textOf(page, '.card-best') }
      runs.push({ name, read, shown, mark, saved, card, expected })
      const best = Math.max(...runs.map((one) => one.expected.count))
      const stars = Math.max(...runs.map((one) => one.expected.stars))
      values[`reload-${runs.length}`] = runs.at(-1)
      row(
        `a finish by ${name}, then a reload onto the card`,
        'webgpu',
        `data-result ${JSON.stringify(read.result)} against the rules' ${expected.count}, ${expected.stars} stars, ${expected.ticks} ticks; the result shows ${shown.stars} stars, count ${shown.count}, "${shown.best}"; the mark of the mass at ${mark} of the course; saved ${saved}; after the reload the card shows ${card.stars} stars and "${card.best}"`,
        read.result.finished && read.result.count === expected.count && read.result.stars === expected.stars && read.result.ticks === expected.ticks && mark === '100%' && shown.stars === expected.stars && card.stars === stars && card.best === `Best ${best}` && logged(page).length === 0,
      )
    }
    await page.close()
  }

  if (parts.has('sound')) {
    // Silence before the first press: on the card no context is made and data-sound says so; the card's press
    // makes one, running. Then a run the pilot plays, in which gates are taken before any press and none is heard,
    // and after a press on the stage the next gate is heard. At its end, the voices it sounded by kind of cue
    for (const [backend, flag] of backends) {
      const page = await tab()
      await fresh(page, `level=greenwood&seed=1${flag}`, unlocked)
      await page.until(screenIs('card'))
      await sleep(1500)
      const before = { sound: (await page.attributes()).sound, record: await kept(page) }
      await pressOn(page, '.card .start')
      await page.until('JSON.parse(document.querySelector("#stage")?.dataset.sound ?? "{}").running === true', 5000)
      const after = { sound: (await page.attributes()).sound, record: await kept(page) }
      row(
        'silence before the first press, and a running context after it',
        backend,
        `on the card after 1.5 s: data-sound ${JSON.stringify(before.sound)}, audio contexts made ${before.record.audio.length}, presses ${before.record.presses.length}; after the card's press: data-sound ${JSON.stringify(after.sound)}, contexts made ${after.record.audio.length}, ${round(after.record.audio[0] - after.record.presses[0], 1)} ms after the press`,
        before.record.audio.length === 0 && before.sound.running === false && Object.keys(before.sound.voices).length === 0 && after.record.audio.length === 1 && after.sound.running === true,
      )

      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector("#stage")?.dataset.screen')
      // The first gate the pilot takes adds 4 to the one unit there is
      await page.until('Number(document.querySelector(".count")?.textContent) >= 5', 30000)
      const unpressed = { sound: (await page.attributes()).sound, record: await kept(page), count: await textOf(page, '.count') }
      await page.press(450, 420)
      await page.until('(JSON.parse(document.querySelector("#stage")?.dataset.sound ?? "{}").voices?.gate ?? 0) > 0', 30000)
      const heard = { sound: (await page.attributes()).sound, count: await textOf(page, '.count') }
      await page.until(hasResult, 150000)
      await sleep(300)
      const end = { sound: (await page.attributes()).sound, result: (await page.attributes()).result, record: await kept(page) }
      values[`sound-${backend}`] = { before, after: after.sound, unpressed, heard, end }
      row(
        'gates taken before the first press are not heard, and the next one after it is',
        backend,
        `count ${unpressed.count} with no press: data-sound ${JSON.stringify(unpressed.sound)}, contexts made ${unpressed.record.audio.length}; after a press on the stage, at count ${heard.count}: data-sound ${JSON.stringify(heard.sound)}; at the result ${JSON.stringify(end.result)}: data-sound ${JSON.stringify(end.sound)}, ${end.record.sounds.length} writes of it`,
        unpressed.record.audio.length === 0 && unpressed.sound.running === false && Object.keys(unpressed.sound.voices).length === 0 && heard.sound.running === true && heard.sound.voices.gate >= 1,
      )
      await page.close()
    }
  }

  if (parts.has('pause')) {
    // Esc, P and the pause button each pause a run, and the second tab brought to the front hides the first,
    // which pauses it too. Each pause is undone before the next, by the same key or by Resume
    for (const [backend, flag] of backends) {
      const page = await tab()
      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector("#stage")?.dataset.screen')
      await page.until('window.kept.marks.some(([, left]) => left !== "0%")', 30000)
      const found = []
      // Where the progress bar's mark of the mass stands, which moves while the run plays
      const tickNow = () => page.evaluate('document.querySelector(".course-mass")?.style.left')
      for (const { name, pause, resume } of [
        { name: 'Esc', pause: () => page.hold('Escape', 30), resume: () => page.hold('Escape', 30) },
        { name: 'P', pause: () => page.hold('KeyP', 30), resume: () => page.hold('KeyP', 30) },
        { name: 'the pause button', pause: () => pressOn(page, '.hud .pause'), resume: () => pressOn(page, '.paused .resume') },
      ]) {
        await pause()
        let paused = true
        try {
          await page.until(screenIs('paused'), 2000)
        } catch {
          paused = false
        }
        await sleep(500)
        const held = await tickNow()
        await sleep(500)
        const still = (await tickNow()) === held
        if (name === 'P') await page.shot(`${shots}paused-${backend}.png`)
        await resume()
        await page.until(screenIs('playing'), 2000)
        found.push({ name, paused, still })
      }
      // The tab hidden: a second tab brought to the front. The driver tells every tab it has the focus, so that
      // tabs driven side by side keep their frames, and a tab so told stays visible behind another: this one is
      // told no longer
      await page.call('Emulation.setFocusEmulationEnabled', { enabled: false })
      const other = await chrome.page()
      await other.goto('about:blank#other')
      const { targetInfos } = await chrome.send('Target.getTargets')
      const mine = targetInfos.find((info) => info.type === 'page' && info.url.includes('level=greenwood'))
      const front = targetInfos.find((info) => info.type === 'page' && info.url === 'about:blank#other')
      await chrome.send('Target.activateTarget', { targetId: front.targetId })
      let hidden = true
      try {
        await page.until(screenIs('paused'), 3000)
      } catch {
        hidden = false
      }
      const visibility = await page.evaluate('document.visibilityState')
      await chrome.send('Target.activateTarget', { targetId: mine.targetId })
      await sleep(300)
      const back = { visibility: await page.evaluate('document.visibilityState'), screen: (await page.attributes()).screen }
      await other.close()
      values[`pause-${backend}`] = { found, hidden, visibility, back }
      row(
        'Esc, P and the pause button each pause the run, and so does the tab being hidden',
        backend,
        `${found.map((one) => `${one.name}: data-screen paused ${one.paused}, the mass's mark on the progress bar still while paused ${one.still}`).join('; ')}; a second tab brought to the front: the first's visibilityState ${visibility}, data-screen paused ${hidden}; brought back: ${back.visibility}, data-screen ${back.screen}${logged(page).length > 0 ? `; logged: ${logged(page).join(' / ')}` : ''}`,
        found.every((one) => one.paused && one.still) && hidden && logged(page).length === 0,
      )
      await page.close()
    }
  }

  if (parts.has('turn')) {
    // The progress bar at a hold: its mark of the turn stands at the turn's place along the course, and the
    // mark of the mass where the run has come. Read from the page's boxes, and from the picture
    for (const [backend, flag] of backends) {
      const page = await tab()
      const at = 20
      await page.goto(`${base}?level=greenwood&pilot&seed=1&at=${at}${flag}`, 'document.querySelector("#stage")?.dataset.screen')
      await page.until('document.querySelector("#stage")?.dataset.held === "true"', 60000)
      await sleep(300)
      const picture = await page.shot(`${shots}turn-mark-${backend}.png`)
      const boxes = await page.evaluate(
        '(() => { const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }; return { course: box(".course"), turn: box(".course-turn"), mass: box(".course-mass") } })()',
      )
      const share = (mark) => (mark.x + mark.width / 2 - boxes.course.x) / boxes.course.width
      const read = await page.attributes()
      const run = createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, pilot: true })
      while (run.tick < read.tick) run.advance(tickLength, { steer: 0, pace: 0 })
      const box = [Math.floor(boxes.course.x), Math.floor(boxes.turn.y), Math.ceil(boxes.course.x + boxes.course.width), Math.ceil(boxes.turn.y + boxes.turn.height)]
      const gold = await chrome.find(picture, [255, 213, 74], 40, box)
      values[`turn-${backend}`] = { boxes, read, gold, progress: run.progress }
      row(
        `the progress bar at a hold at ${at} seconds`,
        backend,
        `the turn's mark at ${round(share(boxes.turn), 4)} of the course, where the turn stands at ${round(turnShare, 4)}; the mass's mark at ${round(share(boxes.mass), 4)}, where the rules have come ${round(run.progress, 4)} at tick ${read.tick}; the mark's gold in the picture within the bar's box: ${gold.count} pixels${gold.count ? `, centred at column ${round(gold.centroid[0], 1)}, ${round((gold.centroid[0] - boxes.course.x) / boxes.course.width, 4)} of the bar` : ''}`,
        Math.abs(share(boxes.turn) - turnShare) < 0.005 && Math.abs(share(boxes.mass) - run.progress) < 0.005 && gold.count > 0 && Math.abs((gold.centroid[0] - boxes.course.x) / boxes.course.width - turnShare) < 0.01,
      )
      await page.close()
    }
  }

  if (parts.has('worst')) {
    // The worst-seeking pilot loses: the result comes within a second of the loss, with Retry and no Next, and
    // says how far along the mass got, as the rules' own result does
    const expected = played({ pilot: 'worst' })
    for (const [backend, flag] of backends) {
      const page = await tab()
      await page.goto(`${base}?level=greenwood&pilot=worst&seed=1${flag}`, 'document.querySelector("#stage")?.dataset.screen')
      await page.until(screenIs('result'), 60000)
      await sleep(300)
      await page.shot(`${shots}worst-${backend}.png`)
      const record = await kept(page)
      const read = await page.attributes()
      const [lostAt] = record.results[0]
      const shownAt = record.screens.find(([, screen]) => screen === 'result')[0]
      const along = await textOf(page, '.result-along')
      const buttons = await page.evaluate('({ retry: Boolean(document.querySelector(".result .retry")), next: Boolean(document.querySelector(".result .next")) })')
      const named = `${Math.floor(expected.progress * 100)}%`
      values[`worst-${backend}`] = { read, record: { results: record.results, screens: record.screens }, along, buttons }
      row(
        'the worst-seeking pilot loses, and the result says how far it got',
        backend,
        `data-result ${JSON.stringify(read.result)} against the rules' ${JSON.stringify({ finished: expected.finished, count: expected.count, stars: expected.stars, ticks: expected.ticks })}, ${round(expected.progress, 4)} along; the result ${round(shownAt - lostAt, 1)} ms after data-result was written; Retry on the page ${buttons.retry}, Next ${buttons.next}; "${along}"`,
        read.result.ticks === expected.ticks && !read.result.finished && shownAt - lostAt < 1000 && buttons.retry && !buttons.next && along?.includes(named) === true,
      )
      await page.close()
    }
  }

  if (parts.has('hint')) {
    // A first load with the storage empty: the hint for steering is on the page once the run starts, and gone
    // after the first drag. It is read on Splinter, the first level of Space that is built, since the hint is for
    // a player who has finished nothing and Greenwood is locked to one
    for (const [backend, flag] of backends) {
      const page = await tab()
      await fresh(page, `level=splinter&seed=1${flag}`)
      await pressOn(page, '.card .start')
      await page.until('document.querySelector(".hint")', 10000)
      await sleep(500)
      const shown = await page.evaluate('(() => { const hint = document.querySelector(".hint"); return { hidden: hint.hidden, text: hint.textContent, width: hint.getBoundingClientRect().width } })()')
      await page.shot(`${shots}hint-${backend}.png`)
      await page.drag(600, 300, 300, 300, 250)
      let gone = true
      try {
        await page.until('document.querySelector(".hint")?.hidden === true', 2000)
      } catch {
        gone = false
      }
      values[`hint-${backend}`] = { shown, gone }
      row(
        'the steering hint on a first load, until the first drag',
        backend,
        `before the drag: hidden ${shown.hidden}, ${round(shown.width)} px wide, "${shown.text}"; after it, hidden ${gone}`,
        !shown.hidden && shown.width > 0 && gone,
      )
      await page.close()
    }
  }

  if (parts.has('retry')) {
    // A run after a run, CPU throttled four times: pilot runs of Greenwood on seed 1, the first in a fresh tab
    // and three each begun by Retry after a finished run in the same tab. For each, the frames over 8 ms after
    // tick 130, the longest frame and its tick. Each frame is its callbacks timed from outside the game, its tick
    // counted back from the run's result at sixty a second
    const expected = played({ pilot: true })
    for (const [backend, flag] of backends) {
      const page = await tab()
      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector("#stage")?.dataset.screen')
      await page.throttle(4)
      const runs = []
      let begun = 0
      for (let run = 0; run < 4; run++) {
        if (run > 0) begun = await pressOn(page, '.result .retry')
        await page.until(`window.kept.results.length > ${run}`, 300000)
        await page.until(screenIs('result'), 5000)
        const record = await kept(page)
        const [endWhen, text] = record.results[run]
        const result = JSON.parse(text)
        const spans = await spansOf(page)
        const frames = []
        let last = null
        let lastNow = -1
        for (let place = 0; place < spans.length; place += 3) {
          const [now, start, took] = [spans[place], spans[place + 1], spans[place + 2]]
          if (start < begun || start + took > endWhen - 1) continue
          if (last && now === lastNow) {
            last.took = start + took - last.begun
            continue
          }
          lastNow = now
          last = { begun: start, took, tick: Math.round(result.ticks - (endWhen - start) * 0.06) }
          frames.push(last)
        }
        const late = frames.filter((frame) => frame.tick > 130)
        const over = late.filter((frame) => frame.took > 8)
        const longest = late.toSorted((a, b) => b.took - a.took)[0]
        const afterTurn = over.filter((frame) => frame.tick >= 2400)
        runs.push({ run, result, over: over.length, afterTurn: afterTurn.length, overTicks: over.map((frame) => frame.tick), longest, frames: late.length })
        await sleep(500)
      }
      values[`retry-${backend}`] = runs
      const said = (one) => `${one.run === 0 ? 'first in the tab' : `Retry ${one.run}`}: ${one.over} over 8 ms of ${one.frames} (${one.afterTurn} from tick 2400), the longest ${round(one.longest.took, 1)} ms at tick ${one.longest.tick}`
      row(
        'a run after a run, CPU throttled 4 times: frames over 8 ms after tick 130',
        backend,
        `${runs.map(said).join('; ')}; every result ${JSON.stringify(runs.map((one) => [one.result.count, one.result.ticks]))} against the rules' ${expected.count}, ${expected.ticks}`,
        runs.every((one) => one.result.count === expected.count && one.result.ticks === expected.ticks) && runs.every((one) => one.longest.took < 33) ? null : false,
      )
      await page.throttle(1)
      await page.close()
    }
  }
  if (parts.has('profile')) {
    // Where a run begun by Retry shows a stretch of long frames after the turn, a CPU profile of such a run says
    // what its frames hold. Runs of the pilot follow one another by Retry in one tab, CPU throttled four times,
    // each with the profiler on, until one shows ten frames or more over 8 ms from tick 2400, or ten have run.
    // For that run, the milliseconds a frame each function took by itself, in its long frames after the turn and
    // in its other frames from tick 2400 to 2900. The profile's clock is set against the page's by a few
    // milliseconds of work in a function of a known name
    const marker = '(() => { const at = performance.now(); (function levelMark() { const until = performance.now() + 5; let spun = 0; while (performance.now() < until) spun++; return spun })(); return at })()'
    const backendsNamed = backends.filter(([backend]) => given.includes(backend))
    for (const [backend, flag] of backendsNamed.length > 0 ? backendsNamed : backends) {
      const page = await tab()
      const tried = []
      let found = null
      for (let run = 0; run < 10 && !found; run++) {
        // The first run's profile starts once its page has loaded, since a load may move the tab to a new process
        if (run === 0) {
          await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector("#stage")?.dataset.screen')
          await page.throttle(4)
        }
        await page.call('Profiler.enable')
        await page.call('Profiler.setSamplingInterval', { interval: 200 })
        await page.call('Profiler.start')
        const markAt = await page.evaluate(marker)
        const begun = run === 0 ? 0 : await pressOn(page, '.result .retry')
        await page.until(`window.kept.results.length > 0 && window.kept.results.at(-1)[0] > ${begun} && document.querySelector("#stage")?.dataset.screen === "result"`, 300000)
        const profile = (await page.call('Profiler.stop')).profile
        const record = await kept(page)
        const [endWhen, text] = record.results.at(-1)
        const result = JSON.parse(text)
        const spans = await spansOf(page)
        const frames = []
        let last = null
        let lastNow = -1
        for (let place = 0; place < spans.length; place += 3) {
          const [now, start, took] = [spans[place], spans[place + 1], spans[place + 2]]
          if (start < begun || start + took > endWhen - 1) continue
          if (last && now === lastNow) {
            last.took = start + took - last.begun
            continue
          }
          lastNow = now
          last = { begun: start, took, tick: Math.round(result.ticks - (endWhen - start) * 0.06) }
          frames.push(last)
        }
        const long = frames.filter((frame) => frame.tick >= 2400 && frame.took > 8)
        tried.push({ run, long: long.length, longest: Math.max(...frames.filter((frame) => frame.tick > 130).map((frame) => frame.took)) })
        if (long.length >= 10 || run === 9) {
          // Each sample, at the page's time it was taken, with the function it was in
          const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
          const nameOf = (node) => `${node.callFrame.functionName || '(anonymous)'}${node.callFrame.url ? ` ${node.callFrame.url.replace(/\?.*$/, '').replace(/^.*\//, '')}` : ''}`
          let time = profile.startTime
          const samples = profile.samples.map((id, place) => {
            time += profile.timeDeltas[place]
            return { time: time / 1000, weight: Math.min(1, profile.timeDeltas[place] / 1000), name: nameOf(nodes.get(id)) }
          })
          const mark = samples.find((sample) => sample.name.startsWith('levelMark'))
          const offset = mark ? mark.time - markAt : 0
          for (const sample of samples) sample.time -= offset
          const other = frames.filter((frame) => frame.tick >= 2400 && frame.tick <= 2900 && frame.took <= 8)
          const tally = (chosen) => {
            const by = new Map()
            let at = 0
            const sorted = chosen.toSorted((a, b) => a.begun - b.begun)
            for (const sample of samples) {
              while (at < sorted.length && sorted[at].begun + sorted[at].took < sample.time) at++
              if (at < sorted.length && sample.time >= sorted[at].begun) by.set(sample.name, (by.get(sample.name) ?? 0) + sample.weight)
            }
            return by
          }
          const inLong = tally(long)
          const inOther = tally(other)
          const names = [...new Set([...inLong.keys(), ...inOther.keys()])]
          const table = names
            .map((name) => ({ name, long: (inLong.get(name) ?? 0) / Math.max(1, long.length), other: (inOther.get(name) ?? 0) / Math.max(1, other.length) }))
            .toSorted((a, b) => b.long - a.long)
            .slice(0, 10)
          const mean = (list) => list.reduce((sum, frame) => sum + frame.took, 0) / Math.max(1, list.length)
          found = { run, result, marked: Boolean(mark), long: long.length, longTicks: [long[0]?.tick, long.at(-1)?.tick], longMean: mean(long), other: other.length, otherMean: mean(other), table }
        }
      }
      values[`profile-${backend}`] = { tried, found }
      row(
        'what the long frames after the turn hold, in a run begun by Retry, CPU throttled 4 times, by a CPU profile',
        backend,
        `runs tried, frames over 8 ms from tick 2400: ${tried.map((one) => `${one.run === 0 ? 'first' : `Retry ${one.run}`} ${one.long}`).join(', ')}; ${found && found.long >= 10 ? `in ${found.run === 0 ? 'the first' : `Retry ${found.run}`}, ${found.long} long frames from tick ${found.longTicks[0]} to ${found.longTicks[1]}, ${round(found.longMean, 2)} ms by the mean, against ${found.other} other frames from tick 2400 to 2900 at ${round(found.otherMean, 2)} ms; ms a frame by function, long against other: ${found.table.map((one) => `${one.name} ${round(one.long, 2)} against ${round(one.other, 2)}`).join('; ')}${found.marked ? '' : '; the profile held no sample of the marker, so its clock was not set against the page'}` : 'no run showed such a stretch'}`,
        null,
      )
      await page.throttle(1)
      await page.close()
    }
  }
} finally {
  const label = [...parts].join('-')
  writeFileSync(`${shots}table-${label}.md`, `| Check | Backend | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values-${label}.json`, JSON.stringify(values, null, 1))
  await chrome.close()
}
