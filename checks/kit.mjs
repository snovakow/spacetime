// The checks of the kit's entry for looks, of the loading of looks and of what a set piece's skin is told of
// its binding. Each prints a row of one table.
//
//   node --experimental-strip-types checks/kit.mjs binding
//   node --experimental-strip-types checks/kit.mjs [base] lazy
//   node --experimental-strip-types checks/kit.mjs [base] take <name> [fixture]
//   node --experimental-strip-types checks/kit.mjs [base] same <before> <after>
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given.
//
// binding needs no server and no browser. The drawer of the set pieces is driven here, in Node, with stand-ins
// for what the stage hands it, and a made-up skin says what it was told of the binding that holds its piece. The
// page cannot say: the read-out holds nothing a skin is told. Nor can a test beside the drawer, since a test may
// reach no package and the drawer draws with three. Then a fault is planted for each case, in a copy of the
// drawer's file kept with the screenshots, and the case's row must fail on it.
//
// lazy makes a page of its own with the screenshots, outside src: a game of two levels, the second of which
// names a look, and that look as a loader. It reads from the network that the look's file is fetched as the card
// of the level that names it opens, and not before, and takes the page down again. Then, on the site's own page
// and on both backends: the core's own look is not fetched for a game's level, and is fetched once, when it is
// first asked for, where the core's own small game is on the page.
//
// take plays the pilot's run of Greenwood on both backends, or with fixture that of the core's own small game:
// it saves the picture at each of its holds, twice over from two loads, and the result, under
// checks/shots/kit/<name>/. same reads two such sets of one run and says whether the pictures and the counts of
// the second are those of the first, each pair against the floor between the first set's own two loads of that
// hold
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Object3D, Scene } from 'three/webgpu'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { flat } from '../src/core/render/strip/flat.ts'
import { levelWith } from '../src/core/rules/fixture.ts'
import { kinds as registered } from '../src/core/rules/registry.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, load, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const [part, ...names] = given
const shots = (name) => fileURLToPath(new URL(`./shots/kit/${name}/`, import.meta.url))

const rows = []
let failed = false
const row = (check, backend, numbers, pass) => {
  if (pass === false) failed = true
  rows.push(`| ${check} | ${backend} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

const backends = [
  ['webgpu', ''],
  ['webgl', '&webgl'],
]
// The runs whose pictures are taken, each with its holds in seconds of the run. Greenwood's are a third of the
// way along, the rope that holds the tree part worn, and the tree falling
const subjects = {
  greenwood: { name: 'Greenwood', piloted: '?level=greenwood&pilot&seed=1', holds: [20, 40, 43.5] },
  fixture: { name: "the core's own small game", piloted: '?fixture&pilot&seed=1', holds: [10, 30] },
}

// ───── The pictures of the page as it plays ─────

async function take(name, subject = 'greenwood') {
  const { piloted, holds } = subjects[subject]
  const folder = shots(name)
  mkdirSync(folder, { recursive: true })
  const chrome = await launch({ port: 9352, width: 1280, height: 720 })
  const values = { subject, holds: {}, results: {} }
  try {
    // One tab a load, side by side: a hold stops on its tick however the frames fell on the way to it
    const held = async (backend, flag, hold, pass) => {
      const page = await chrome.page()
      await page.goto(`${base}${piloted}&at=${hold}${flag}`, 'document.querySelector("#stage")')
      await page.until('document.querySelector("#stage")?.dataset.held === "true"', 120000)
      const read = await page.attributes()
      await page.shot(`${folder}${backend}-${hold}-${pass}.png`)
      values.holds[`${backend}-${hold}-${pass}`] = { backend: read.backend, tick: read.tick, count: read.count, look: read.look, plain: read.plain, log: page.log.filter((line) => !line.includes('THREE.Clock')) }
      await page.close()
    }
    const ended = async (backend, flag) => {
      const page = await chrome.page()
      await page.goto(`${base}${piloted}${flag}`, 'document.querySelector("#stage")')
      await page.until('document.querySelector("#stage")?.dataset.result', 120000)
      const read = await page.attributes()
      values.results[backend] = { backend: read.backend, result: read.result, look: read.look }
      await page.close()
    }
    await Promise.all([...backends.flatMap(([backend, flag]) => holds.map((hold) => held(backend, flag, hold, 'a'))), ...backends.map(([backend, flag]) => ended(backend, flag))])
    await Promise.all(backends.flatMap(([backend, flag]) => holds.map((hold) => held(backend, flag, hold, 'b'))))
  } finally {
    await chrome.close()
  }
  writeFileSync(`${folder}values.json`, JSON.stringify(values, null, 1))
  for (const [backend] of backends) {
    const result = values.results[backend]
    row(`${name}: the pilot's run of ${subjects[subject].name} on seed 1, to its result`, backend, `data-backend ${result.backend}, data-look ${result.look}, data-result ${JSON.stringify(result.result)}`, null)
    for (const hold of holds) {
      const one = values.holds[`${backend}-${hold}-a`]
      row(`${name}: held at ${hold} s`, backend, `data-backend ${one.backend}, tick ${one.tick}, count ${one.count}, data-look ${one.look}, things drawn plain ${one.plain.length}`, null)
    }
  }
}

async function same(before, after) {
  const [first, second] = [shots(before), shots(after)]
  const [was, is] = [JSON.parse(readFileSync(`${first}values.json`, 'utf8')), JSON.parse(readFileSync(`${second}values.json`, 'utf8'))]
  const subject = was.subject ?? 'greenwood'
  if ((is.subject ?? 'greenwood') !== subject) throw new Error('The two sets are of different runs')
  const { holds } = subjects[subject]
  const chrome = await launch({ port: 9352, width: 1280, height: 720 })
  try {
    for (const [backend] of backends) {
      const [then, now] = [was.results[backend], is.results[backend]]
      row(`the result of the pilot's run of ${subjects[subject].name} on seed 1`, backend, `before ${JSON.stringify(then.result)}, after ${JSON.stringify(now.result)}; data-look ${then.look} and ${now.look}`, JSON.stringify(then.result) === JSON.stringify(now.result) && then.backend === backend && now.backend === backend)
      for (const hold of holds) {
        const picture = (folder, pass) => load(`${folder}${backend}-${hold}-${pass}.png`)
        const floor = await chrome.compare(picture(first, 'a'), picture(first, 'b'))
        const again = await chrome.compare(picture(second, 'a'), picture(second, 'b'))
        const across = await chrome.compare(picture(first, 'a'), picture(second, 'a'))
        const [a, b] = [was.holds[`${backend}-${hold}-a`], is.holds[`${backend}-${hold}-a`]]
        // The same within the floor's mean and 1, and its share and a thousandth
        const pass = floor.mean <= 1 && across.mean <= floor.mean + 1 && across.share <= floor.share + 0.001 && a.tick === b.tick && a.count === b.count && JSON.stringify(a.plain) === JSON.stringify(b.plain)
        row(
          `the picture held at ${hold} s, tick ${a.tick}`,
          backend,
          `the floor between two loads before: mean ${round(floor.mean)}, share ${round(floor.share, 5)}; between two loads after: mean ${round(again.mean)}, share ${round(again.share, 5)}; before against after: mean ${round(across.mean)}, share ${round(across.share, 5)}; count ${a.count} and ${b.count}; data-plain ${JSON.stringify(a.plain) === JSON.stringify(b.plain) ? 'the same' : `${JSON.stringify(a.plain)} and ${JSON.stringify(b.plain)}`}`,
          pass,
        )
      }
    }
  } finally {
    await chrome.close()
  }
}

// ───── The loading of a look ─────

// The page this check makes: a game of two levels, both Greenwood's own, of which the second names a look, and
// that look as a loader. It stands with the screenshots, which git ignores and the dev server still serves
const pageFiles = {
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width" />\n    <link rel="icon" href="data:," />\n    <title>A made-up look</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.ts"></script>\n  </body>\n</html>\n',
  'page.ts': [
    "import { mount } from '/src/core/page.ts'",
    "import { game } from '/src/games/spacetime/game.ts'",
    "const journey = game.journeys.find((one) => one.levels.some((held) => 'play' in held))!",
    "const level = journey.levels.find((held) => 'play' in held)!",
    "const root = document.getElementById('root')",
    "if (!root) throw new Error('The page has no element to put the game in')",
    "mount({",
    "  root,",
    "  game: { id: 'made-up', title: 'Made up', journeys: [{ ...journey, levels: [{ ...level, id: 'bare' }] }, { ...journey, id: 'dressed-journey', levels: [{ ...level, id: 'dressed', look: 'madeUp' }] }] },",
    "  looks: { madeUp: () => import('./look.ts') },",
    "  site: 'made-up',",
    "})",
    '',
  ].join('\n'),
  'look.ts': ["import { defineLook, defineSound } from '/src/core/kit.ts'", "export default defineLook({ id: 'made-up', palette: { strip: '#7a5c9c' } })", "export const sound = defineSound({ gate: { kind: 'tone', pitch: 3 } })", ''].join('\n'),
}

async function lazy() {
  const folder = shots('page')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  for (const [name, text] of Object.entries(pageFiles)) writeFileSync(`${folder}${name}`, text)
  const address = `${base}checks/shots/kit/page/index.html`
  const chrome = await launch({ port: 9352, width: 1280, height: 720 })
  try {
    // What the browser fetched of the page's own files and of the loading of looks, in the order it asked, each
    // with when it asked and when it had it, in milliseconds of the page's life
    const fetched = (page) =>
      page.evaluate(`performance.getEntriesByType('resource').filter((one) => /kit\\/page\\/|shell\\/looks\\.ts|core\\/kit\\.ts|looks\\/proof\\.ts|game\\/fixture\\.ts/.test(one.name)).map((one) => ({ name: one.name.replace(/^.*\\/(?=[^/]+\\/[^/]+$)/, '').replace(/\\?.*$/, ''), asked: Math.round(one.startTime), had: Math.round(one.responseEnd) }))`)
    const said = (list) => list.map((one) => `${one.name} asked at ${one.asked} ms and had at ${one.had}`).join('; ')
    const isLook = (one) => one.name === 'page/look.ts'
    // The kit's entry is the look's own import, so it comes with the first look and not with the page
    const isKit = (one) => one.name === 'core/kit.ts'
    // When the card came onto the page, by the page's own clock, kept from before any of its script runs
    const open = async (query, at = address) => {
      const page = await chrome.page()
      await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `window.cardAt = null; new MutationObserver(() => { if (window.cardAt === null && document.querySelector('#stage')?.dataset.screen === 'card') window.cardAt = Math.round(performance.now()) }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-screen'] })` })
      await page.goto(`${at}${query}`, 'document.querySelector("#stage")?.dataset.screen === "card"')
      return page
    }

    // The card of the level that names no look: the page holds the loader, and the look's file is not fetched
    const bare = await open('?level=bare')
    await sleep(2000)
    const [bareRead, bareFetched] = [await bare.attributes(), await fetched(bare)]
    row(
      'the card of a level that names no look is open, and the look the page holds a loader for is not fetched',
      'webgpu',
      `two seconds after the card: data-screen ${bareRead.screen}, data-level ${bareRead.level}, data-look ${bareRead.look}; fetched of the page, of the loading of looks and of the kit's entry: ${said(bareFetched)}; requests that failed: ${bare.failed.length}${bare.failed.length > 0 ? ` (${bare.failed.join('; ')})` : ''}`,
      bareRead.screen === 'card' && bareRead.level === 'bare' && bareRead.look === 'plain' && bareFetched.some((one) => one.name === 'page/page.ts') && !bareFetched.some(isLook) && !bareFetched.some(isKit) && bare.failed.length === 0,
    )
    await bare.close()

    // The card of the level that names it: fetched once, after the page's own script and the shell's loading of
    // looks had come, and the page then says its id
    const dressed = await open('?level=dressed')
    await dressed.until('document.querySelector("#stage")?.dataset.look === "made-up"', 20000)
    const [read, got, cardAt] = [await dressed.attributes(), await fetched(dressed), await dressed.evaluate('window.cardAt')]
    const look = got.filter(isLook)
    const before = got.filter((one) => !isLook(one) && !isKit(one))
    const kit = got.filter(isKit)
    row(
      "the card of the level that names the look opens, and the look's file is fetched then, once",
      'webgpu',
      `data-screen ${read.screen}, data-level ${read.level}, data-look ${read.look}; fetched: ${said(got)}; the card itself came onto the page at ${cardAt} ms, the look being asked for as its level is opened; requests that failed: ${dressed.failed.length}${dressed.failed.length > 0 ? ` (${dressed.failed.join('; ')})` : ''}`,
      read.screen === 'card' && read.level === 'dressed' && read.look === 'made-up' && look.length === 1 && before.length === 2 && before.every((one) => one.had <= look[0].asked) && kit.length === 1 && kit[0].asked >= look[0].had && dressed.failed.length === 0,
    )

    // Kept: the run that starts from the card is drawn in the look at once, and its file is not fetched again
    await dressed.evaluate('document.querySelector(".card .start").click()')
    await dressed.until('document.querySelector("#stage")?.dataset.screen === "playing"', 20000)
    await sleep(1500)
    const [playing, again] = [await dressed.attributes(), await fetched(dressed)]
    await dressed.shot(`${shots('')}lazy-playing.png`)
    row(
      'the look is kept: the run started from the card is drawn in it, and its file is not fetched again',
      'webgpu',
      `a second and a half into play: data-screen ${playing.screen}, data-look ${playing.look}, data-backend ${playing.backend}; fetches of the look's file ${again.filter(isLook).length}; the page's log, three's clock aside: ${dressed.log.filter((line) => !line.includes('THREE.Clock')).map((line) => line.slice(0, 90)).join(' | ') || 'nothing'}`,
      playing.screen === 'playing' && playing.look === 'made-up' && again.filter(isLook).length === 1,
    )
    await dressed.close()

    // A level that names a look the page holds no loader for is drawn plain, and the page says so once
    const lost = await chrome.page()
    writeFileSync(`${folder}page.ts`, pageFiles['page.ts'].replace("look: 'madeUp'", "look: 'missing'"))
    await sleep(300)
    await lost.goto(`${address}?level=dressed`, 'document.querySelector("#stage")?.dataset.screen === "card"')
    await sleep(1000)
    const lostRead = await lost.attributes()
    const warned = lost.log.filter((line) => line.includes("'missing'"))
    row('a level that names a look the page has no loader for is drawn plain, and the page says so', 'webgpu', `data-look ${lostRead.look}; the page's log: ${warned.join(' | ') || 'nothing of it'}`, lostRead.look === 'plain' && warned.length === 1)
    await lost.close()

    // The core's own look. On this check's own page, a game's level that names no look is drawn plain, and the
    // core's look is not fetched for it; on the site's own page, with the core's own small game on it, its look is
    // fetched once, as its level is first opened or played, after the small game itself and the loading of looks
    // had come
    const isProof = (one) => one.name === 'looks/proof.ts'
    // The browser asks the site once for its icon, after the first of its pages has loaded, and the site names none,
    // so the 404 falls on whichever of its pages comes first. This load takes it: it is held until its own failed
    // requests show the icon's 404, or five seconds have passed, and is read for nothing
    const first = await chrome.page()
    await first.goto(base, 'document.querySelector("#stage")?.dataset.screen')
    for (let waited = 0; waited < 5000 && !first.failed.some((one) => one.includes('/favicon.ico')); waited += 100) await sleep(100)
    await first.close()
    for (const [backend, flag] of backends) {
      const site = await open(`?level=bare${flag}`)
      await sleep(2000)
      const [gameRead, gameFetched] = [await site.attributes(), await fetched(site)]
      row("a game's level that names no look is drawn plain, and the core's own look is not fetched for it", backend, `two seconds after the card: data-backend ${gameRead.backend}, data-level ${gameRead.level}, data-look ${gameRead.look}; fetched: ${said(gameFetched)}`, gameRead.backend === backend && gameRead.look === 'plain' && gameFetched.some((one) => one.name === 'shell/looks.ts') && !gameFetched.some(isProof))
      await site.close()

      const card = await open(`?fixture&level=fixture${flag}`, base)
      await card.until('document.querySelector("#stage")?.dataset.look !== "plain"', 20000).catch(() => {})
      // The renderer says what it started on a little after the card is up
      await card.attribute('backend')
      const [cardRead, cardFetched, shownAt] = [await card.attributes(), await fetched(card), await card.evaluate('window.cardAt')]
      const proof = cardFetched.filter(isProof)
      const earlier = cardFetched.filter((one) => !isProof(one))
      row(
        "with the core's own small game on the page, its look is fetched as its level's card opens, once",
        backend,
        `data-backend ${cardRead.backend}, data-screen ${cardRead.screen}, data-level ${cardRead.level}, data-look ${cardRead.look}; fetched: ${said(cardFetched)}; the card itself came onto the page at ${shownAt} ms; requests that failed: ${card.failed.length}`,
        cardRead.backend === backend && cardRead.screen === 'card' && cardRead.look === 'proof' && proof.length === 1 && earlier.length === 2 && earlier.every((one) => one.had <= proof[0].asked) && card.failed.length === 0,
      )
      await card.close()

      const run = await chrome.page()
      await run.goto(`${base}?fixture&pilot&seed=1&at=2${flag}`, 'document.querySelector("#stage")?.dataset.held === "true"', 60000)
      const [runRead, runFetched] = [await run.attributes(), await fetched(run)]
      row("and where the pilot plays it at once, past the card, its look is fetched as the run is made, once", backend, `held at tick ${runRead.tick}: data-backend ${runRead.backend}, data-screen ${runRead.screen}, data-look ${runRead.look}, things drawn plain ${runRead.plain.length}; fetched: ${said(runFetched)}`, runRead.backend === backend && runRead.look === 'proof' && runFetched.filter(isProof).length === 1)
      await run.close()
    }
  } finally {
    await chrome.close()
    rmSync(folder, { recursive: true, force: true })
  }
}

// ───── What a set piece's skin is told of its binding ─────

const drawerFile = fileURLToPath(new URL('../src/core/render/props/setPieces.ts', import.meta.url))
const greenwood = game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === 'greenwood')

// The faults, each a change to the drawer's own text that breaks one case, with the row that must then fail
const faults = [
  { name: 'the share is taken over the count as it stands, so it is always 1', row: 'worn', from: 'blocker.count / laid', to: 'blocker.count / blocker.count' },
  { name: 'the binding is told as whole while it is worn, and only said once it breaks', row: 'worn', from: 'Math.max(0, Math.min(1, blocker.count / laid))', to: '1' },
  { name: 'a skin is no longer told once its binding is broken', row: 'broken', from: 'const blocker = world.blockers[by[each]]\n', to: 'const blocker = world.blockers[by[each]]\n        if (blocker.broken) return\n' },
  { name: 'a broken binding is read by its count alone, which a blocker tied again and broken with some left would hide', row: 'broken', from: 'blocker.broken || !(laid > 0) ? 0', to: '!(laid > 0) ? 0.5', also: { from: 'Math.max(0, Math.min(1, blocker.count / laid))', to: 'Math.max(0.01, Math.min(1, blocker.count / laid))' } },
  { name: 'it is told before the rope is touched as less than whole', row: 'whole', from: 'let left = 1\n', to: 'let left = 0.99\n' },
  { name: 'a skin is told whether it asks or not', row: 'without', from: 'if (!skins[place].prop.bound) continue', to: '', also: { from: 'skins[place].prop.bound?.(place, left)', to: 'skins[place].prop.bound(place, left)' } },
  { name: 'every piece is taken as held, whichever blocker frees it', row: 'unheld', from: 'blocker.frees?.setPieces?.includes(place)', to: 'blocker.frees?.setPieces' },
  { name: 'a piece that nothing holds is told all the same', row: 'unheld', from: 'if (by.length === 0) continue', to: '' },
  { name: 'the greatest of two bindings is told, where the least is left', row: 'least', from: 'if (share < left) left = share', to: 'if (each === 0 || share > left) left = share' },
  { name: 'only the first blocker that holds a piece is read', row: 'least', from: 'for (let each = 0; each < by.length; each++) {', to: 'for (let each = 0; each < 1; each++) {' },
]

// The drawer's cases, on the drawer a file gives. It gives each case's name with whether it held and what was
// read, and never throws: a drawer that throws fails the case it threw in
async function bindingCases(file) {
  const { setPieces: makeDrawer } = await import(pathToFileURL(file).href)
  const cases = []
  const note = (name, pass, numbers) => cases.push({ name, pass, numbers })
  const guarded = (name, body) => {
    try {
      body()
    } catch (error) {
      note(name, false, `the drawer threw: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // What the stage hands a drawer, each a stand-in: a scene, the view of the run, and the look's context
  const stage = () => {
    const scene = new Scene()
    const play = { alpha: 0, centre: { s: 0, x: 0, lastS: 0, lastX: 0 } }
    const unbuilt = []
    let look = null
    const drawer = makeDrawer({ scene, play, events: { ready() {}, failed: (name) => unbuilt.push(name) }, look: () => look, drawers: {} })
    return {
      failed: unbuilt,
      take(run, skins) {
        look = { palette: { setPiece: '#6f7f5a' }, level: run.level, play, shape: flat.shape({ kind: 'flat' }, run.level.play.strip, flat.tuning) }
        drawer.take({ run, sequence: null, look: skins ? { id: 'made-up', skins: { setPieces: skins } } : null, variant: null, options: { tier: 'full', bands: true, reduceMotion: false, debug: false, measure: false, without: null } })
      },
      // One tick of the rules, and the frame after it
      step(run) {
        run.advance(tickLength, { steer: 0, pace: 0 })
        Object.assign(play.centre, run.world.centre)
        drawer.draw({ tick: run.tick, alpha: 0, stepped: true })
      },
      dispose: () => drawer.dispose(),
    }
  }
  // A made-up skin: it draws nothing, and keeps what it was told and how often it was handed its piece. One
  // that listens has the member, and one that does not has none
  const madeUp = (listens) => {
    const kept = { told: [], sets: 0 }
    const skin = () => ({ object: new Object3D(), set: () => void kept.sets++, show() {}, ...(listens ? { bound: (index, left) => void kept.told.push([index, left]) } : {}), dispose() {} })
    return { kept, skin }
  }
  const pilots = () => createRun(greenwood, { ...startOf(game, greenwood, emptyProgress), seed: 1, pilot: true })
  // The rope that holds the tree: the blocker of the level that frees its one set piece
  const ropeAt = greenwood.play.blockers.findIndex((blocker) => blocker.frees?.setPieces?.includes(0))
  const whole = greenwood.play.blockers[ropeAt].count

  // Greenwood, through the pilot's whole run: after every step the tree's skin is read against the rules
  let ticks = { hit: -1, broke: -1, end: -1 }
  let result = null
  guarded('whole', () => {
    const run = pilots()
    const tree = madeUp(true)
    const on = stage()
    on.take(run, { tree: tree.skin })
    const atTake = tree.kept.told.slice()
    const before = { steps: 0, amiss: [] }
    const worn = { steps: 0, amiss: [], rose: 0, said: new Set() }
    const broken = { steps: 0, amiss: [] }
    let last = 1
    let felled = false
    while (!run.result && run.tick < 6000) {
      const had = tree.kept.told.length
      on.step(run)
      const rope = run.world.blockers[ropeAt]
      const told = tree.kept.told.slice(had)
      // One telling a step, of the tree's own place, is what every case asks first
      const one = told.length === 1 && told[0][0] === 0 ? told[0][1] : NaN
      const share = rope.count / whole
      if (ticks.hit < 0 && rope.count < whole) ticks.hit = run.tick
      if (ticks.broke < 0 && rope.broken) ticks.broke = run.tick
      if (run.world.setPieces[0].stage !== 'armed') felled = true
      const where = rope.broken ? broken : ticks.hit < 0 ? before : worn
      where.steps++
      const due = rope.broken ? 0 : ticks.hit < 0 ? 1 : share
      if (!(one === due)) where.amiss.push(`tick ${run.tick}: told ${told.map(([index, left]) => `${index}: ${round(left, 4)}`).join(' and ') || 'nothing'}, due ${round(due, 4)}`)
      if (where === worn) {
        if (one > last) worn.rose++
        worn.said.add(one)
      }
      last = one
    }
    ticks.end = run.tick
    result = run.result
    const some = (list) => (list.length > 0 ? ` (${list.slice(0, 2).join('; ')})` : '')
    note('whole', atTake.length === 1 && atTake[0][0] === 0 && atTake[0][1] === 1 && before.steps > 0 && before.amiss.length === 0, `as the run is taken the tree's skin is told ${atTake.map(([index, left]) => `${left} of piece ${index}`).join(', ') || 'nothing'}; the rope, blocker ${ropeAt} of ${whole}, is first hit in tick ${ticks.hit}; steps before it ${before.steps}, of which told other than 1, or not once: ${before.amiss.length}${some(before.amiss)}`)
    note('worn', worn.steps > 0 && worn.amiss.length === 0 && worn.rose === 0 && worn.said.size > 2, `from tick ${ticks.hit} to the tick before ${ticks.broke}: ${worn.steps} steps, of which told other than the rope's count over ${whole}, or not once: ${worn.amiss.length}${some(worn.amiss)}; steps in which it rose: ${worn.rose}; shares told: ${worn.said.size}, from ${round(Math.max(...worn.said), 4)} down to ${round(Math.min(...worn.said), 4)}`)
    note('broken', ticks.broke > 0 && broken.steps === ticks.end - ticks.broke + 1 && broken.amiss.length === 0 && felled && on.failed.length === 0, `the rope breaks in the step that ends at tick ${ticks.broke}, the tick the rules stamp on it being ${run.world.blockers[ropeAt].since}; from that step to the run's end at tick ${ticks.end}: ${broken.steps} steps, of which told other than 0, or not once: ${broken.amiss.length}${some(broken.amiss)}; the tree fell: ${felled}; the run ended on ${result?.count}`)
    on.dispose()
  })

  // A skin without the member, and the plain slab: neither is handed anything of the binding, and the run goes on
  guarded('without', () => {
    const run = pilots()
    const deaf = madeUp(false)
    const on = stage()
    on.take(run, { tree: deaf.skin })
    let steps = 0
    while (!run.result && run.tick < 6000) {
      on.step(run)
      steps++
    }
    const plainRun = pilots()
    const plainOn = stage()
    plainOn.take(plainRun, null)
    let plainSteps = 0
    while (!plainRun.result && plainRun.tick < 6000) {
      plainOn.step(plainRun)
      plainSteps++
    }
    note('without', deaf.kept.told.length === 0 && deaf.kept.sets === steps + 1 && on.failed.length === 0 && plainOn.failed.length === 0 && run.result?.count === plainRun.result?.count && run.result?.finished === true, `a skin with no such member: told ${deaf.kept.told.length} times over ${steps} steps, handed its piece ${deaf.kept.sets} times, the run ending on ${run.result?.count} at tick ${run.tick}; the plain slab: ${plainSteps} steps, ending on ${plainRun.result?.count}; parts that failed to build: ${on.failed.length + plainOn.failed.length}`)
    on.dispose()
    plainOn.dispose()
  })

  // A level of this check's own, the rules' small one over a table made here: a verb that wears the level's
  // blockers by what the level says, and a set piece that does nothing, which this check arms by hand
  const chip = { built: true, tuning: {}, act: (world, spec) => void world.blockers.forEach((blocker, index) => (world.tick < (spec.until[index] ?? 0) && !blocker.broken ? (blocker.count -= spec.by[index] ?? 0) : 0)) }
  const prop = { built: true, tuning: {}, step() {} }
  const small = (blockers, setPieces, by, until) => createRun(levelWith({ gates: [], pickups: [], verb: { kind: 'chip', until, by }, blockers, setPieces }), { seed: 1, kinds: { ...registered, verbs: { chip }, setPieces: { prop } } })

  // Two pieces, one held by a blocker and one that no blocker frees
  guarded('unheld', () => {
    const run = small([{ count: 4, s: 30, x: 3.5, width: 0.5, frees: { setPieces: [0] } }, { count: 6, s: 60, x: -3.5, width: 0.5 }], [{ kind: 'prop', id: 'held' }, { kind: 'prop', id: 'loose' }], [0.5, 0.5], [40, 40])
    const [held, loose] = [madeUp(true), madeUp(true)]
    const on = stage()
    on.take(run, { held: held.skin, loose: loose.skin })
    for (let tick = 0; tick < 12; tick++) on.step(run)
    const said = held.kept.told.map(([, left]) => left)
    note('unheld', loose.kept.told.length === 0 && loose.kept.sets === 13 && held.kept.told.length === 13 && held.kept.told.every(([index]) => index === 0) && said[0] === 1 && said.at(-1) === 0 && on.failed.length === 0, `over 12 steps the piece a blocker of 4 frees is told ${held.kept.told.length} times, from ${said[0]} down to ${said.at(-1)}; the piece no blocker frees is told ${loose.kept.told.length} times and handed its state ${loose.kept.sets} times; the blocker that frees nothing stands at ${run.world.blockers[1].count}`)
    on.dispose()
  })

  // One piece held by two blockers, worn at different rates: the least of the two shares is told
  guarded('least', () => {
    const run = small([{ count: 4, s: 30, x: 3.5, width: 0.5, frees: { setPieces: [0] } }, { count: 10, s: 60, x: -3.5, width: 0.5, frees: { setPieces: [0] } }], [{ kind: 'prop', id: 'held' }], [0.25, 1], [8, 3])
    const held = madeUp(true)
    const on = stage()
    on.take(run, { held: held.skin })
    const amiss = []
    const lower = new Set()
    for (let tick = 0; tick < 8; tick++) {
      const had = held.kept.told.length
      on.step(run)
      const shares = run.world.blockers.map((blocker, index) => (blocker.broken ? 0 : blocker.count / [4, 10][index]))
      const told = held.kept.told.slice(had).map(([, left]) => left)
      if (!(told.length === 1 && told[0] === Math.min(...shares))) amiss.push(`tick ${run.tick}: told ${told.join(' and ') || 'nothing'}, the two stand at ${shares.map((share) => round(share, 4)).join(' and ')}`)
      lower.add(shares[0] < shares[1] ? 'the first' : shares[1] < shares[0] ? 'the second' : 'neither')
    }
    note('least', amiss.length === 0 && lower.has('the first') && lower.has('the second'), `a piece held by blockers of 4 and 10, the first worn by 0.25 a tick for 8 ticks and the second by 1 a tick for 3, read over 8 steps: steps told other than the lesser share, or not once: ${amiss.length}${amiss.length > 0 ? ` (${amiss.slice(0, 2).join('; ')})` : ''}; the lesser was ${[...lower].join(', then ')}; told at the end ${held.kept.told.at(-1)?.[1]}`)
    on.dispose()
  })

  // Tied again: the binding of a piece that has acted and stands armed again is whole again. No kind built yet
  // arms a piece again, so the piece is armed here by hand, and the row is reported, not held
  guarded('tied', () => {
    const run = small([{ count: 4, s: 30, x: 3.5, width: 0.5, frees: { setPieces: [0] }, again: true }], [{ kind: 'prop', id: 'held' }], [0.5], [8])
    const held = madeUp(true)
    const on = stage()
    on.take(run, { held: held.skin })
    const pass = (steps) => {
      for (let tick = 0; tick < steps; tick++) on.step(run)
      return held.kept.told.at(-1)?.[1]
    }
    const whenBroken = pass(12)
    const piece = run.world.setPieces[0]
    Object.assign(piece, { stage: 'acting', since: run.tick })
    const whileActing = pass(5)
    Object.assign(piece, { stage: 'armed', since: run.tick })
    const again = pass(5)
    note('tied', null, `a blocker of 4 that is tied again, worn by half a tick: broken, its piece is told ${whenBroken}; while the piece acts ${whileActing}; once the piece stands armed again ${again}, the blocker standing at ${run.world.blockers[0].count}${run.world.blockers[0].broken ? ', broken' : ''}`)
    on.dispose()
  })
  return { cases, ticks, result }
}

const caseNames = {
  whole: "a made-up skin for Greenwood's tree is told 1 until the rope is first hit",
  worn: "then at every step the rope's count over its whole count, which never rises while the rope stands",
  broken: 'and 0 from the step the rope breaks',
  without: 'a made-up skin without the member is handed nothing, and the run goes on',
  unheld: "a piece that no blocker frees, in a level of the check's own, is told nothing",
  least: 'a piece that two blockers free is told the least of the two',
  tied: 'reported, not held: a binding tied again is whole again',
}

async function binding() {
  const real = await bindingCases(drawerFile)
  for (const one of real.cases) row(caseNames[one.name], 'node', one.numbers, one.pass)

  // Each fault is planted in a copy of the drawer's file, which is played through the same cases: the row it is
  // planted for must fail. The copy stands with the screenshots, which git ignores, and is taken away again
  const folder = shots('faults')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  const source = readFileSync(drawerFile, 'utf8')
  try {
    for (const [place, fault] of faults.entries()) {
      const changes = [fault, ...(fault.also ? [fault.also] : [])]
      if (!changes.every((change) => source.split(change.from).length === 2)) {
        row(`with a fault planted, ${fault.name}`, 'node', "the fault could not be planted: the drawer's text no longer holds what it changes, once", false)
        continue
      }
      const file = `${folder}fault-${place}.ts`
      writeFileSync(file, changes.reduce((text, change) => text.replace(change.from, change.to), source))
      const faulty = await bindingCases(file)
      const failing = faulty.cases.filter((one) => one.pass === false).map((one) => one.name)
      const aimed = faulty.cases.find((one) => one.name === fault.row)
      row(`with a fault planted, ${fault.name}: the row "${caseNames[fault.row]}" fails`, 'node', `rows that fail: ${failing.map((name) => `"${caseNames[name]}"`).join(', ') || 'none'}; that row then reads: ${aimed ? aimed.numbers.slice(0, 260) : 'nothing'}`, failing.includes(fault.row))
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  return real
}

if (part === 'binding' && names.length === 0) await binding()
else if (part === 'lazy' && names.length === 0) await lazy()
else if (part === 'take' && (names.length === 1 || (names.length === 2 && names[1] === 'fixture'))) await take(names[0], names[1])
else if (part === 'same' && names.length === 2) await same(names[0], names[1])
else {
  console.error('Parts: binding, lazy, take <name> [fixture], same <before> <after>')
  exit(2)
}
const table = `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`
mkdirSync(shots(''), { recursive: true })
writeFileSync(`${shots('')}table-${[part, ...names].join('-')}.md`, table)
exit(failed ? 1 : 0)
