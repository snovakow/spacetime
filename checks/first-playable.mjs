// The checks of the first playable page: the site's page, played through the shell on WebGPU and on WebGL 2,
// against the rules played here in Node. Each prints a row of one table, which is saved beside the screenshots.
//
//   node --experimental-strip-types checks/first-playable.mjs [base] [part ...]
//
// The base is the address of a server of the page, http://localhost:5300/ unless given. The parts are pictures,
// results, input, turn, heap and timing, all of them unless some are named. Pictures are compared against a
// floor: two loads of one held moment give each backend's floor, and two pictures are the same where the mean
// is no more than the floor's and 1, and the share of pixels that differ no more than the floor's and a
// thousandth, the share edge-aware between two backends
import { mkdirSync, writeFileSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createRun, emptyProgress, playThrough, record, startOf, tickLength, writeProgress } from '../src/core/index.ts'
import { fixtureGame } from '../src/core/game/fixture.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const parts = new Set(given.length > 0 ? given : ['pictures', 'results', 'input', 'turn', 'heap', 'timing'])
const shots = fileURLToPath(new URL('./shots/first-playable/', import.meta.url))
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

// The rules here, as the page plays them: a level of the game or of the core's own, started as the page starts it
const levelOf = (id) => [...game.journeys, ...fixtureGame.journeys].flatMap((journey) => journey.levels).find((level) => level.id === id)
const gameOf = (id) => (fixtureGame.journeys.some((journey) => journey.levels.some((level) => level.id === id)) ? fixtureGame : game)
function heldAt(id, seed, tick, options = {}) {
  const level = levelOf(id)
  const run = createRun(level, { ...startOf(gameOf(id), level, emptyProgress), seed, pilot: true, ...options })
  while (run.tick < tick && !run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  return { tick: run.tick, count: run.count, units: run.world.units.count, pickups: run.world.pickups.count }
}
const finished = (id, seed) => playThrough(levelOf(id), { ...startOf(gameOf(id), levelOf(id), emptyProgress), seed, pilot: true })

const chrome = await launch({ port: 9334 })
const pages = []
// A pool of tabs, so that loads that only wait on the game's clock wait side by side
async function pool(tasks, width = 4) {
  while (pages.length < width) pages.push(await chrome.page())
  const done = new Array(tasks.length)
  let next = 0
  await Promise.all(
    pages.slice(0, width).map(async (page) => {
      while (next < tasks.length) {
        const place = next++
        done[place] = await tasks[place](page)
      }
    }),
  )
  return done
}

// Loads an address, runs what it is handed while the page plays, waits for the hold or the result, and gives
// the attributes, the screenshot and what the page logged
const isHeld = 'document.querySelector("#stage")?.dataset.held === "true"'
const hasResult = 'document.querySelector("#stage")?.dataset.result'
function visit(query, { name, until = isHeld, during, timeout = 150000 } = {}) {
  return async (page) => {
    const started = Date.now()
    await page.goto(`${base}?${query}`, 'document.querySelector("#stage")?.dataset.backend')
    if (during) await during(page)
    await page.until(until, timeout)
    // A frame more, so that the picture is the one the attributes were read from
    await sleep(150)
    const picture = await page.shot(name ? `${shots}${name}.png` : undefined)
    const read = await page.attributes()
    const text = await page.evaluate('document.querySelector(".count")?.textContent ?? null')
    return { read, picture, text, seconds: round((Date.now() - started) / 1000, 1), log: [...page.log], failed: [...page.failed] }
  }
}

// Greenwood stands after Splinter in Space, so on a device that has never played its card is locked. A check that
// starts it from its card first hands the page a save in which Splinter is finished on one star and carries
// nothing on, made by the core's own functions, so that Greenwood is open and starts as it does from nothing
const unlocked = writeProgress(record(emptyProgress, 'space', 'splinter', { finished: true, count: 1, stars: 1, ticks: 1, progress: 1 }, {}))

// A level the address names without the pilot opens on its card, and its run starts at the card's own start
// control: pressed here as a player presses it, once the card is on the page. Where the card is locked, the page
// is handed the save that opens it and loaded again first
async function pressStart(page) {
  const carded = 'document.querySelector("#stage")?.dataset.screen === "card" && document.querySelector(".card .start")'
  await page.until(carded, 30000)
  if (await page.evaluate('document.querySelector(".card .start").disabled')) {
    await page.evaluate(`localStorage.setItem("spacetime:spacetime:progress", ${JSON.stringify(unlocked)})`)
    await page.goto(await page.evaluate('location.href'), carded, 30000)
  }
  const [x, y] = await page.evaluate('(() => { const box = document.querySelector(".card .start").getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()')
  await page.press(x, y)
}

// Two pictures, read against a floor: the same, different, or neither
function judge(found, floor) {
  const share = floor.edge === undefined ? found.share : found.edge
  if (found.mean <= floor.mean + 1 && share <= floor.share + 0.001) return 'same'
  if (found.mean > floor.mean + 4 || share > floor.share + 0.01) return 'differ'
  return 'unsettled'
}
const said = (found) => `mean ${round(found.mean)}, share plain ${round(found.share, 5)}, edge-aware ${round(found.edge, 5)}`

// The run's own ticks, read in the page. The host the page's game was handed is found from the stage's wrapper,
// through React's own record of the tree, and a listener of the host's frames counts the runs that come into
// play and keeps the tick of the one in play. reach() settles in the frame in which the nth run comes to a tick,
// so a window opens and shuts between two frames, where the run stands and not where the page's clock does: a
// run that starts later still holds the same span of its course. What this makes is no file's under src/, and is
// counted nowhere
const watcher = `(() => {
  if (window.watched) return true
  const element = document.querySelector('#stage')
  const key = element && Object.keys(element).find((name) => name.startsWith('__reactFiber$'))
  let host = null
  for (let fiber = key ? element[key] : null; fiber && !host; fiber = fiber.return) host = fiber.memoizedProps?.host ?? null
  if (!host) return false
  const watched = { host, run: null, runs: 0, tick: -1, wanted: null }
  host.onFrame((view) => {
    if (view.run !== watched.run) { watched.run = view.run; if (view.run) watched.runs++ }
    watched.tick = view.run ? view.tick : -1
    const wanted = watched.wanted
    if (wanted && watched.runs === wanted.runs && watched.tick >= wanted.tick) { watched.wanted = null; wanted.done(watched.tick) }
  })
  window.watched = watched
  window.reach = (runs, tick) => new Promise((done) => {
    if (watched.runs === runs && watched.tick >= tick) done(watched.tick)
    else watched.wanted = { runs, tick, done }
  })
  return true
})()`
// A second run of the level on the same page load, with no reload between, started as the page starts one
const secondRun = 'watched.host.actions.play(watched.host.store.getState().level)'

// Every allocation of the nth run of a page from one of its ticks to another, sampled every byte with those
// since collected kept: each sample's size, and the function that made it, by its name, file, line and column.
// It gives the tick the run stood at once the sampling had begun, and the tick of the frame in which it was
// asked to stop, the stop being sent at once; the tick read once the profile has come back would be later,
// since a profile of every allocation takes a while to build and send
async function everyAllocation(page, runs, from, to) {
  await page.evaluate(`reach(${runs}, ${from})`)
  await page.call('HeapProfiler.enable')
  await page.call('HeapProfiler.startSampling', { samplingInterval: 1, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
  const opened = await page.evaluate('watched.tick')
  const shut = await page.evaluate(`reach(${runs}, ${to})`)
  const { profile } = await page.call('HeapProfiler.stopSampling')
  const nodes = new Map()
  const walk = (node) => {
    const frame = node.callFrame
    nodes.set(node.id, { name: frame.functionName || '(anonymous)', source: frame.url, url: frame.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, ''), line: frame.lineNumber + 1, column: frame.columnNumber })
    for (const below of node.children) walk(below)
  }
  walk(profile.head)
  return { opened, shut, samples: profile.samples.map((sample) => ({ size: sample.size, ...nodes.get(sample.nodeId) })) }
}

// Whether a function's body allocates anything, read from the text the page was served, at the line and column
// the profile gives for the function. The text is read as tokens, and the body is taken to allocate where it
// holds any of: a new object, an array or object written out, a function or class made inside it, a spread, a
// template with a value in it, a regular expression, a string joined to another written out, a loop over an
// iterator, an await or a yield, arguments, a call of one of the built-ins that make or may grow something, or
// where it is async or a generator. An error made as the function throws is passed over, since a throw ends the
// run, which the page would show. What the reading cannot see is a sum of two strings held in names, which reads
// as a sum of numbers; and a body it cannot find, an arrow's body that is one expression among them, is not read
const served = new Map()
const allocatingCalls = new Set(['map', 'filter', 'slice', 'splice', 'concat', 'split', 'join', 'flat', 'flatMap', 'from', 'of', 'keys', 'values', 'entries', 'fromEntries', 'assign', 'create', 'bind', 'toString', 'toFixed', 'toPrecision', 'padStart', 'padEnd', 'repeat', 'replace', 'replaceAll', 'trim', 'trimStart', 'trimEnd', 'toUpperCase', 'toLowerCase', 'substring', 'substr', 'charAt', 'subarray', 'toSorted', 'toReversed', 'toSpliced', 'with', 'sort', 'push', 'unshift', 'set', 'add', 'then', 'catch', 'finally', 'match', 'matchAll', 'exec', 'stringify', 'parse', 'getOwnPropertyNames'])
const allocatingGlobals = new Set(['String', 'Array', 'Object', 'Symbol', 'Promise', 'structuredClone'])
const leadingWords = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'const', 'let', 'var'])
function tokensOf(text, start) {
  const list = []
  let cursor = start
  let depth = 0
  const word = /[A-Za-z_$\u0080-\uffff]/
  const marks = ['...', '===', '!==', '**=', '>>>', '<<=', '>>=', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>']
  while (cursor < text.length) {
    const c = text[cursor]
    if (/\s/.test(c)) {
      cursor++
      continue
    }
    if (c === '/' && text[cursor + 1] === '/') {
      cursor = text.indexOf('\n', cursor)
      if (cursor < 0) break
      continue
    }
    if (c === '/' && text[cursor + 1] === '*') {
      cursor = text.indexOf('*/', cursor + 2) + 2
      if (cursor < 2) break
      continue
    }
    const from = cursor
    if (c === '"' || c === "'") {
      cursor++
      while (cursor < text.length && text[cursor] !== c) cursor += text[cursor] === '\\' ? 2 : 1
      list.push({ kind: 'string', text: text.slice(from, ++cursor), from })
    } else if (c === '`') {
      let held = false
      cursor++
      while (cursor < text.length && text[cursor] !== '`') {
        if (text[cursor] === '\\') cursor += 2
        else if (text[cursor] === '$' && text[cursor + 1] === '{') {
          held = true
          cursor = tokensOf(text, cursor + 2).end
        } else cursor++
      }
      list.push({ kind: 'template', held, from, text: text.slice(from, ++cursor) })
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[cursor + 1]))) {
      while (cursor < text.length && (/[0-9A-Za-z_.]/.test(text[cursor]) || (/[+-]/.test(text[cursor]) && /[eE]/.test(text[cursor - 1])))) cursor++
      list.push({ kind: 'number', text: text.slice(from, cursor), from })
    } else if (word.test(c)) {
      while (cursor < text.length && /[A-Za-z0-9_$\u0080-\uffff]/.test(text[cursor])) cursor++
      list.push({ kind: 'word', text: text.slice(from, cursor), from })
    } else if (c === '/' && (() => {
      const last = list.at(-1)
      return !last || (last.kind === 'mark' && ![')', ']', '}'].includes(last.text)) || (last.kind === 'word' && leadingWords.has(last.text))
    })()) {
      let inClass = false
      cursor++
      while (cursor < text.length && (inClass || text[cursor] !== '/')) {
        if (text[cursor] === '\\') cursor++
        else if (text[cursor] === '[') inClass = true
        else if (text[cursor] === ']') inClass = false
        cursor++
      }
      cursor++
      while (cursor < text.length && /[a-z]/.test(text[cursor])) cursor++
      list.push({ kind: 'regex', text: text.slice(from, cursor), from })
    } else {
      const mark = marks.find((one) => text.startsWith(one, cursor)) ?? c
      cursor += mark.length
      if (mark === '{') depth++
      if (mark === '}' && --depth < 0) return { list, end: cursor }
      list.push({ kind: 'mark', text: mark, from })
    }
  }
  return { list, end: cursor }
}
// The place of the bracket that closes the one at a token, or -1 where none does
function closing(list, place) {
  const pairs = { '(': ')', '[': ']', '{': '}' }
  const open = list[place].text
  let depth = 0
  for (let index = place; index < list.length; index++) {
    if (list[index].kind !== 'mark') continue
    if (list[index].text === open) depth++
    else if (list[index].text === pairs[open] && --depth === 0) return index
  }
  return -1
}
async function bodyRead(source, line, column) {
  if (!served.has(source)) served.set(source, await fetch(source).then((answer) => (answer.ok ? answer.text() : null), () => null))
  const text = served.get(source)
  if (text === null) return { read: false, why: 'its file could not be fetched' }
  const starts = [0]
  for (let cut = text.indexOf('\n'); cut >= 0; cut = text.indexOf('\n', cut + 1)) starts.push(cut + 1)
  if (line > starts.length) return { read: false, why: 'its line is past the file' }
  const { list } = tokensOf(text, starts[line - 1] + column)
  const lineOf = (token) => starts.findLastIndex((start) => start <= token.from) + 1
  const makes = []
  let place = 0
  while (list[place]?.kind === 'word' && ['async', 'function', 'get', 'set', 'static'].includes(list[place].text) && list[place + 1]?.text !== '(') {
    if (list[place].text === 'async') makes.push(`async, line ${lineOf(list[place])}`)
    place++
  }
  if (list[place]?.text === '*') {
    makes.push(`a generator, line ${lineOf(list[place])}`)
    place++
  }
  let params = []
  if (list[place]?.kind === 'word' && list[place + 1]?.text === '=>') place++
  else {
    if (list[place]?.kind === 'word' && list[place + 1]?.text === '(') place++
    if (list[place]?.text !== '(') return { read: false, why: 'no parameters were found where the profile puts the function' }
    const shut = closing(list, place)
    if (shut < 0) return { read: false, why: 'its parameters do not close' }
    params = list.slice(place + 1, shut)
    place = shut + 1
  }
  if (list[place]?.text === '=>') place++
  if (list[place]?.text !== '{') return { read: false, why: 'its body is one expression, or was not found' }
  const end = closing(list, place)
  if (end < 0) return { read: false, why: 'its body does not close' }
  const scan = (tokens, inParams) => {
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index]
      const last = index > 0 ? tokens[index - 1] : { kind: 'mark', text: inParams ? '(' : '{' }
      const next = tokens[index + 1]
      const where = `line ${lineOf(token)}`
      if (token.kind === 'word' && token.text === 'new' && last.kind === 'word' && last.text === 'throw') {
        while (tokens[index + 1] && (tokens[index + 1].kind === 'word' || tokens[index + 1].text === '.')) index++
        if (tokens[index + 1]?.text === '(') index = closing(tokens, index + 1)
        if (index < 0) break
        continue
      }
      if (token.kind === 'word' && last.text !== '.' && ['new', 'function', 'class', 'await', 'yield', 'arguments'].includes(token.text)) makes.push(`${token.text}, ${where}`)
      else if (token.kind === 'word' && token.text === 'of' && last.text !== '.') makes.push(`a loop over an iterator, ${where}`)
      else if (token.kind === 'word' && (last.text === '.' || last.text === '?.') && next?.text === '(' && allocatingCalls.has(token.text)) makes.push(`.${token.text}(), ${where}`)
      else if (token.kind === 'word' && last.text !== '.' && next?.text === '(' && allocatingGlobals.has(token.text)) makes.push(`${token.text}(), ${where}`)
      else if (token.kind === 'template' && token.held) makes.push(`a template with a value in it, ${where}`)
      else if (token.kind === 'regex') makes.push(`a regular expression, ${where}`)
      else if (token.kind === 'mark' && token.text === '=>') makes.push(`a function made inside it, ${where}`)
      else if (token.kind === 'mark' && token.text === '...') makes.push(`a spread, ${where}`)
      else if (token.kind === 'mark' && (token.text === '+' || token.text === '+=') && [last.kind, next?.kind].some((kind) => kind === 'string' || kind === 'template')) makes.push(`a string joined, ${where}`)
      else if (token.kind === 'mark' && token.text === '[') {
        const literal = inParams ? last.text === '=' : (last.kind === 'mark' && ![')', ']', '?.'].includes(last.text)) || (last.kind === 'word' && leadingWords.has(last.text))
        if (literal) makes.push(`an array, ${where}`)
      } else if (token.kind === 'mark' && token.text === '{') {
        const object = inParams
          ? last.text === '='
          : (last.kind === 'mark' && !['{', '}', ';', ')'].includes(last.text)) || (last.kind === 'word' && leadingWords.has(last.text) && !['const', 'let', 'var', 'else', 'do'].includes(last.text))
        if (object) makes.push(`an object, ${where}`)
      }
    }
  }
  scan(params, true)
  scan(list.slice(place + 1, end), false)
  return { read: true, makes, lines: [lineOf(list[place]), lineOf(list[end])] }
}

// The samples of a window under src/ that are not twelve bytes, each by its size and its function, with their
// count
const oddOf = (samples, layer) => {
  const odd = new Map()
  for (const sample of samples) {
    if (!layer(sample.url) || sample.size === 12) continue
    const key = `${sample.size} bytes in ${sample.name} ${sample.url.replace('/src/core/', '')}:${sample.line}`
    const found = odd.get(key) ?? { ...sample, count: 0 }
    found.count++
    odd.set(key, found)
  }
  return odd
}
// Each sample of the first run's window read against the cases that let one pass: its function's body allocates
// nothing, which makes it the engine's own; or it is absent from the same span of the second run, which makes it
// once in the page's life. A sample neither passes fails where it lies in the rules, the scale or the game, which
// import no package and so cannot be traced to three, or where fails says so; and is otherwise reported, for a
// reader to trace it to three, as the one object a frame three's inlined render makes, which no script here can
// do
async function judged(first, second, fails = () => false) {
  const read = []
  for (const [key, sample] of first) {
    const body = await bodyRead(sample.source, sample.line, sample.column)
    const later = second.get(key)?.count ?? 0
    const quiet = body.read && body.makes.length === 0
    const reading = body.read ? (quiet ? `its body, lines ${body.lines.join(' to ')}, allocates nothing` : `its body makes ${body.makes.slice(0, 4).join('; ')}${body.makes.length > 4 ? ', and more' : ''}`) : `its body was not read: ${body.why}`
    let verdict
    if (quiet) verdict = 'passes, its body allocating nothing'
    else if (later === 0) verdict = 'passes, absent from the same span of the second run'
    else if (fails(sample)) verdict = `FAILS by how often it comes; the one case left that could pass it is that it is traced to three, which a reader would have to show`
    else if (/\/src\/core\/(rules|scale|game)\//.test(sample.url)) verdict = 'FAILS, lying where nothing reaches three'
    else verdict = `reported: a reader must check that this ${sample.size}-byte object of ${sample.name} is traced to three, as the one object a frame three's inlined render makes`
    read.push({ key, count: sample.count, later, reading, verdict })
  }
  const others = [...second.entries()].filter(([key]) => !first.has(key)).map(([key, sample]) => `${sample.count} of ${key}`)
  const pass = read.some((one) => one.verdict.startsWith('FAILS')) ? false : read.some((one) => one.verdict.startsWith('reported')) ? null : true
  const text = `${read.map((one) => `${one.count} of ${one.key} (in the second run ${one.later}); ${one.reading}: ${one.verdict}`).join('; ') || 'none'}${others.length > 0 ? `; in the second run's span alone: ${others.join('; ')}` : ''}`
  return { pass, text, read, others }
}

try {
  if (parts.has('pictures')) {
    // Each held moment twice on each backend: the floor, and the pair of backends against the larger floor
    const moments = [
      ['greenwood-600', 'level=greenwood&pilot&seed=1&at=10', 'greenwood', 600],
      ['fixture-2500', `fixture&pilot&seed=1&at=${2500 / 60}`, 'fixture', 2500],
      ['greenwood-after-turn', 'level=greenwood&pilot&seed=1&at=45', 'greenwood', 2700],
    ]
    const tasks = []
    for (const [name, query] of moments) for (const [backend, flag] of backends) for (const time of [1, 2]) tasks.push(visit(`${query}${flag}`, { name: `${name}-${backend}-${time}` }))
    const seen = await pool(tasks)
    let place = 0
    for (const [name, , id, tick] of moments) {
      const expected = heldAt(id, 1, tick)
      const floors = {}
      const firsts = {}
      for (const [backend] of backends) {
        const [one, two] = [seen[place++], seen[place++]]
        firsts[backend] = one
        const floor = await chrome.compare(one.picture, two.picture)
        floors[backend] = floor
        values[`${name}-${backend}`] = { one: one.read, two: two.read, floor, seconds: [one.seconds, two.seconds] }
        row(`floor: two loads of ${name}`, backend, `${said(floor)}; backend read back ${one.read.backend}, ${two.read.backend}; tick ${one.read.tick} and ${two.read.tick}`, floor.mean <= 1 && one.read.backend === backend && two.read.backend === backend)
        row(`held: data-tick on two loads of ${name}`, backend, `${one.read.tick} and ${two.read.tick}, held ${one.read.held} and ${two.read.held}; the rules here: tick ${expected.tick}`, one.read.tick === two.read.tick && one.read.tick === expected.tick && one.read.held === true)
        const units = one.read.instances.units.reduce((a, b) => a + b, 0)
        const pickups = one.read.instances.pickups.reduce((a, b) => a + b, 0)
        row(`instances: ${name}`, backend, `units ${JSON.stringify(one.read.instances.units)} for ${expected.units} units held, pickups ${JSON.stringify(one.read.instances.pickups)} for ${expected.pickups}; count ${one.read.count}, on screen ${one.text}; draws ${JSON.stringify(one.read.draws)}`, units === expected.units && pickups === expected.pickups && one.read.count === expected.count && Number(one.text) === expected.count)
      }
      const pair = await chrome.compare(firsts.webgpu.picture, firsts.webgl.picture)
      const floor = { mean: Math.max(floors.webgpu.mean, floors.webgl.mean), share: Math.max(floors.webgpu.share, floors.webgl.share), edge: true }
      values[`${name}-pair`] = pair
      row(`the two backends' pictures: ${name}`, 'both', `${said(pair)}; floor mean ${round(floor.mean)} share ${round(floor.share, 5)}: ${judge(pair, floor)}`, judge(pair, floor) === 'same')
    }

    // Sight: the rows above where it ends are dark, labels and all
    const sighted = await pool(backends.map(([backend, flag]) => visit(`level=greenwood&pilot&seed=1&sight=20&at=10${flag}`, { name: `sight-20-${backend}` })))
    for (const [index, one] of sighted.entries()) {
      const [sight, ends] = one.read.sight
      const above = await chrome.rows(one.picture, 0, Math.floor(ends))
      values[`sight-${backends[index][0]}`] = { sight: one.read.sight, above }
      row(`sight: the rows above data-sight's row are dark`, backends[index][0], `data-sight [${sight}, ${ends}]; rows 0 to ${Math.floor(ends)}: mean ${round(above.mean, 2)}, brightest ${above.top}`, sight === 20 && ends > 0 && above.mean < 16)
    }

    // Without the debug flag no panel is on the page and nothing of the debug view is fetched; with it, both are
    for (const debug of [false, true]) {
      const [one] = await pool([visit(`level=greenwood&pilot&seed=1&at=2${debug ? '&debug' : ''}`, {})], 1)
      const page = pages[0]
      const panel = await page.evaluate('Boolean(document.querySelector("[class*=leva-]"))')
      const fetched = await page.evaluate('performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => /Debug|leva|drei/.test(name)).length')
      row(`debug panel ${debug ? 'with' : 'without'} ?debug`, 'webgpu', `leva panel on the page: ${panel}; requests for the debug view, leva or drei: ${fetched}; held at tick ${one.read.tick}`, debug ? panel && fetched > 0 : !panel && fetched === 0)
    }
  }

  if (parts.has('results')) {
    // With the pilot and a set seed the page ends on the count the rules end on here, on both backends
    const runs = [
      ['greenwood', 1, 'level=greenwood&pilot&seed=1'],
      ['greenwood', 4, 'level=greenwood&pilot&seed=4'],
      ['fixture', 1, 'fixture&pilot&seed=1'],
    ]
    const tasks = []
    for (const [, , query] of runs) for (const [, flag] of backends) tasks.push(visit(`${query}${flag}`, { until: hasResult, timeout: 200000 }))
    const seen = await pool(tasks)
    let place = 0
    for (const [id, seed] of runs) {
      const expected = finished(id, seed)
      for (const [backend] of backends) {
        const one = seen[place++]
        const result = one.read.result
        values[`result-${id}-${seed}-${backend}`] = one.read
        row(`result: ${id}, seed ${seed}, the pilot`, backend, `data-result ${JSON.stringify(result)}; on screen ${one.text}; data-level ${one.read.level}; the rules here ${expected.count}, ${expected.stars} stars, ${expected.ticks} ticks; rig fastest ${one.read.rig.fastest} degrees a second, yaw ${one.read.rig.yaw}`, result.count === expected.count && result.stars === expected.stars && result.ticks === expected.ticks && result.finished === expected.finished && Number(one.text) === expected.count && one.read.level === id && one.read.backend === backend)
      }
    }
  }

  if (parts.has('input')) {
    // One screen width of drag, or a key held, takes the mass from one wall to the other. Read at a hold, with
    // the player steering
    // The page is 900 wide, so a drag from its last column to its first is one width less a pixel
    const [right, left, mid] = [899, 0, 300]
    const ready = (page) => page.until('document.querySelector(".count") && !document.querySelector(".count").hidden', 30000)
    const tasks = [
      { name: 'drag a width to the left', at: 1.5, ends: 'left', during: async (page) => (await pressStart(page), await ready(page), await page.drag(right, mid, left, mid, 250)) },
      { name: 'drag a width left, then a width right', at: 3.5, ends: 'right', during: async (page) => (await pressStart(page), await ready(page), await page.drag(right, mid, left, mid, 250), await sleep(1200), await page.drag(left, mid, right, mid, 250)) },
      { name: 'hold the left key', at: 1.5, ends: 'left', during: async (page) => (await pressStart(page), await ready(page), await page.hold('ArrowLeft', 600)) },
      { name: 'hold the left key, then the right', at: 3.5, ends: 'right', during: async (page) => (await pressStart(page), await ready(page), await page.hold('ArrowLeft', 600), await sleep(600), await page.hold('ArrowRight', 1000)) },
    ]
    const seen = await pool(tasks.map((task) => visit(`level=greenwood&seed=1&at=${task.at}`, { during: task.during })))
    for (const [place, task] of tasks.entries()) {
      const { x, tick } = seen[place].read
      values[`input-${task.name}`] = seen[place].read
      row(`steering: ${task.name}`, 'webgpu', `data-x ${x} at tick ${tick}; the walls stand at -4 and 4`, task.ends === 'right' ? x >= 3.9 : x <= -3.9)
    }
  }

  if (parts.has('turn')) {
    // Greenwood with the pilot: the rig never yaws, before, through and after its turn, and the cross at the
    // mass's centre stands higher in the picture after it. Then, steered by the player, a drag to the left after
    // the turn moves the mass towards the left wall
    const holds = [
      ['before', 38],
      ['through', 40.75],
      ['after', 44],
    ]
    const seen = await pool(holds.map(([name, at]) => visit(`level=greenwood&pilot&seed=1&debug&at=${at}`, { name: `turn-${name}-debug` })))
    const crosses = []
    for (const [place, [name]] of holds.entries()) {
      const one = seen[place]
      // The cross is drawn in the scene, so the level's look lies over it and pales it: it is found as what is
      // near a paled magenta, widely
      const cross = await chrome.find(one.picture, [255, 70, 245], 75)
      crosses.push(cross)
      values[`turn-${name}`] = { read: one.read, cross }
      row(`rig at a hold ${name} the turn (tick ${one.read.tick})`, 'webgpu', `data-rig ${JSON.stringify(one.read.rig)}; the cross's centroid at row ${cross.count ? round(cross.centroid[1], 1) : 'none'}`, Math.abs(one.read.rig.yaw) < 1e-6 && one.read.rig.fastest <= 30)
    }
    row('the cross after the turn stands higher than before it', 'webgpu', `rows ${round(crosses[0].centroid[1], 1)} before, ${round(crosses[2].centroid[1], 1)} after; road in view ahead after the turn ${seen[2].read.rig.ahead} seconds`, crosses[2].centroid[1] < crosses[0].centroid[1])

    const steered = await pool([
      visit('level=greenwood&seed=1&mass=200&at=45', { during: pressStart }),
      // Unsteered, the count is 551 from the last loss on the middle line at 36 seconds; the drag comes after the
      // turn, at 40, and before the hold
      visit('level=greenwood&seed=1&mass=200&at=45', { during: (page) => pressStart(page).then(() => page.until('document.querySelector(".count")?.textContent === "551"', 60000)).then(() => sleep(6000)).then(() => page.drag(899, 300, 0, 300, 250)) }),
    ])
    row('after the turn a drag to the left moves the mass to the left wall', 'webgpu', `data-x ${steered[0].read.x} unsteered, ${steered[1].read.x} with the drag, at tick ${steered[1].read.tick}`, steered[1].read.x < steered[0].read.x && steered[1].read.x <= -3.9)
  }

  if (parts.has('timing')) {
    // A pilot run of Greenwood alone, on each backend: the frame's work and a tick's, the first sixty frames
    // passed over. And the phone's stand-in: the CPU throttled four times
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4]) {
        const page = pages[0] ?? (pages.push(await chrome.page()), pages[0])
        // Set once the page has loaded, since a navigation clears it. The frames it misses are among the sixty
        // the times pass over
        const one = await visit(`level=greenwood&pilot&seed=1${flag}${rate > 1 ? '&tier=phone' : ''}`, { until: hasResult, timeout: 300000, during: (loaded) => loaded.throttle(rate) })(page)
        await page.throttle(1)
        values[`timing-${backend}-${rate}`] = one.read
        row(`frame and step over a pilot run of Greenwood${rate > 1 ? ', CPU throttled 4 times' : ''}`, backend, `data-frame-ms ${JSON.stringify(one.read.frameMs)}, data-step-ms ${JSON.stringify(one.read.stepMs)} (mean, worst); count ${one.read.result.count}`, null)
      }
    }
  }

  if (parts.has('heap')) {
    // Thirty seconds of a pilot run, begun a second after it starts, with every sample kept: the bytes a tick
    // under src/, by layer, and every function there. Then every allocation from the run's tick 60 to its tick
    // 540, eight seconds, the window opened and shut on the run's own ticks, so that a sample's size is the size
    // of what was made: a number the engine boxed is twelve bytes. The same span is then taken again in a second
    // run on the same page load. Any other size passes only where its function's body allocates nothing, or
    // where it is absent from the second run's span; one that neither passes fails where it lies in the rules,
    // the scale or the game, and is otherwise reported, for a reader to trace to three
    const layer = (url) => (/\/src\/core\/rules\//.test(url) ? 'rules' : /\/src\/core\/render\//.test(url) ? 'render' : /\/src\/core\/(shell|input)\//.test(url) ? 'shell' : /\/src\//.test(url) ? 'other src' : null)
    for (const [backend, flag] of backends) {
      const page = pages[0] ?? (pages.push(await chrome.page()), pages[0])
      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector(".count") && !document.querySelector(".count").hidden')
      await sleep(1000)
      const seconds = 30
      const samples = await page.heap(seconds, 1024)
      const ticks = seconds * 60
      const sums = {}
      const named = new Map()
      for (const sample of samples) {
        const where = layer(sample.url)
        if (!where) continue
        sums[where] = (sums[where] ?? 0) + sample.size
        const key = `${sample.name} ${sample.url.replace('/src/core/', '')}:${sample.line}`
        named.set(key, (named.get(key) ?? 0) + sample.size)
      }
      const perTick = Object.fromEntries(Object.entries(sums).map(([where, bytes]) => [where, round(bytes / ticks, 1)]))
      values[`heap-${backend}-${seconds}`] = { perTick, named: [...named.entries()].sort((a, b) => b[1] - a[1]).map(([key, bytes]) => [key, round(bytes / ticks, 1)]) }
      row(`heap: ${seconds} s of a pilot run, a sample each 1024 bytes`, backend, `bytes a tick under src/ ${JSON.stringify(perTick)}; functions: ${values[`heap-${backend}-${seconds}`].named.map(([key, bytes]) => `${key} ${bytes}`).join('; ') || 'none'}`, null)

      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector(".count") && !document.querySelector(".count").hidden')
      await page.until(watcher)
      const [opens, shuts] = [60, 540]
      const first = await everyAllocation(page, 1, opens, shuts)
      await page.evaluate(secondRun)
      const second = await everyAllocation(page, 2, opens, shuts)
      const span = first.shut - first.opened
      const every = {}
      for (const sample of first.samples) if (layer(sample.url)) every[layer(sample.url)] = (every[layer(sample.url)] ?? 0) + sample.size
      const everyTick = Object.fromEntries(Object.entries(every).map(([where, bytes]) => [where, round(bytes / span, 1)]))
      const spans = [first, second].map((one) => [one.opened, one.shut])
      const onTicks = spans.every(([opened, shut]) => opened >= opens && opened - opens <= 2 && shut >= shuts && shut - shuts <= 2)
      const reading = await judged(oddOf(first.samples, layer), oddOf(second.samples, layer))
      values[`heap-${backend}-every`] = { perTick: everyTick, spans, read: reading.read, secondOnly: reading.others }
      row(`heap: every allocation from tick ${opens} to ${shuts} of a pilot run, and the same span of a second run on the same page load`, backend, `the windows held ticks ${spans.map(([opened, shut]) => `${opened} to ${shut}`).join(' and ')}; bytes a tick under src/ ${JSON.stringify(everyTick)}; samples under src/ other than twelve bytes: ${reading.text}`, onTicks ? reading.pass : false)
    }
  }
} finally {
  // Named for the parts run, so that a run of some parts keeps what a run of the others wrote
  const named = [...parts].join('-')
  writeFileSync(`${shots}table-${named}.md`, `| Check | Backend | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values-${named}.json`, JSON.stringify(values, (key, value) => (key === 'picture' ? undefined : value), 1))
  await chrome.close()
}
