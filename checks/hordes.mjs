// The checks of a horde: Greenwood with its six thousand bodies, played by the pilot on WebGPU and on WebGL 2,
// against the same run played here in Node. Each prints a row of one table, which is saved beside the
// screenshots.
//
//   node --experimental-strip-types checks/hordes.mjs [base] [part ...]
//
// The base is the address of a server of the page, http://localhost:5300/ unless given. The parts are throttle,
// holds, worst, sizes, rows, heap and labels, all of them unless some are named; with saved beside rows, the
// pictures of the last run are read again and no page is loaded, and labels alone needs neither a server nor a
// browser. Times are read one tab at a time, and mean nothing while anything else is at work on the machine
import { mkdirSync, writeFileSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath } from 'node:url'
import { Scene } from 'three/webgpu'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { plainBodies, plainShots, plainUnits } from '../src/core/render/crowd/plain.ts'
import { blockers as blockersDrawer } from '../src/core/render/props/blockers.ts'
import { qualityOf } from '../src/core/render/quality.ts'
import { flat } from '../src/core/render/strip/flat.ts'
import { levelWith } from '../src/core/rules/fixture.ts'
import { kinds as registered } from '../src/core/rules/registry.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, load, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const parts = new Set(given.length > 0 ? given : ['throttle', 'holds', 'worst', 'sizes', 'rows', 'heap', 'labels'])
const shots = fileURLToPath(new URL('./shots/hordes/', import.meta.url))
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

// The two ticks the level's own test names: the one in which the mass first draws its fifteen hundred units
// while the horde still stands, and the one in which the horde stands nearest the mass. And two moments for
// pictures: one early, where the rig has settled and squads stand in the far band, and the second of those ticks
const full = 2310
const nearest = 3223
const settled = 1338
const at = (tick) => `level=greenwood&pilot&seed=1&at=${tick / 60}`

// The rules here, as the page plays them: the pilot's run of Greenwood, held at a tick, with the kinds of cue
// the rules queued in each tick on the way, and how many of its bodies are marked for the other shape
const level = game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === 'greenwood')
function heldAt(tick, options = {}) {
  const run = createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, pilot: true, ...options })
  const cues = []
  let place = 0
  while (run.tick < tick && !run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    place = run.cues.read(place, (kind, _s, _x, _amount, when) => (cues[when] ??= new Set()).add(kind))
  }
  let marked = 0
  for (let body = 0; body < run.world.bodies.count; body++) if (run.world.bodies.state[body * 4 + 2] !== 0) marked++
  return { tick: run.tick, count: run.count, units: run.world.units.count, bodies: run.world.bodies.count, shots: run.world.shots.count, marked, cues }
}

const isHeld = 'document.querySelector("#stage")?.dataset.held === "true"'
const sum = (list) => list.reduce((total, one) => total + one, 0)
// The labels are read here in Node, so a run of that part alone starts no browser
const chrome = [...parts].some((part) => part !== 'labels') ? await launch({ port: 9340, width: 1280, height: 720 }) : null

// The triangles of each crowd's plain shape, from the geometry its own skin makes, and of a sprite's card. None
// of the three has a simpler shape for the middle band, which is then drawn with the near band's
const made = { palette: { unit: '#ffffff', threat: '#ffffff', prey: '#ffffff', shot: '#ffffff' }, nodes: { heading: 1 } }
const trianglesOf = (skin) => {
  const { geometry } = skin.near(made, {})
  return (geometry.index ?? geometry.attributes.position).count / 3
}
const shape = { units: trianglesOf(plainUnits), bodies: trianglesOf(plainBodies), shots: trianglesOf(plainShots) }
const card = 2
// What the three crowds come to in triangles, counted from the instances each band draws
const triangles = (instances) => sum(Object.keys(shape).map((crowd) => (instances[crowd][0] + instances[crowd][1]) * shape[crowd] + instances[crowd][2] * card))
// The same instances drawn with no bands: every one its shape
const unbanded = (instances) => sum(Object.keys(shape).map((crowd) => sum(instances[crowd]) * shape[crowd]))

// Every frame's callbacks timed from outside the game, into an array made once: the frame's own time, which
// every callback of one frame is handed alike, when the callback began, on the page's clock, and how long it
// took. And when the hold was reached
const recorder = `{
  window.spans = new Float64Array(3 * 16384)
  window.spanCount = 0
  const ask = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (callback) => ask((now) => {
    const begun = performance.now()
    callback(now)
    if (window.spanCount < 16384) { window.spans[3 * window.spanCount] = now; window.spans[3 * window.spanCount + 1] = begun; window.spans[3 * window.spanCount + 2] = performance.now() - begun; window.spanCount++ }
  })
  const stage = document.querySelector('#stage')
  new MutationObserver(() => { if (!window.heldWhen && stage.dataset.held === 'true') window.heldWhen = performance.now() }).observe(stage, { attributes: true, attributeFilter: ['data-held'] })
}`
// A few milliseconds of work in a function of a known name, with the page's time as it began: where a CPU
// profile's samples find the name, the profile's clock is set against the page's
const marker = '(() => { const at = performance.now(); (function hordesMark() { const until = performance.now() + 5; let spun = 0; while (performance.now() < until) spun++; return spun })(); return at })()'

// Loads an address in a tab and waits for its hold. The CPU's throttle is set once the page has loaded, and the
// frames that misses are among the sixty the times pass over
async function visit(page, query, { name, rate = 1, timeout = 240000, record = false, profile = false } = {}) {
  await page.goto(`${base}?${query}`, 'document.querySelector("#stage")?.dataset.backend')
  if (record) await page.evaluate(recorder)
  let markAt = null
  if (profile) {
    await page.call('Profiler.enable')
    await page.call('Profiler.setSamplingInterval', { interval: 200 })
    await page.call('Profiler.start')
    markAt = await page.evaluate(marker)
  }
  await page.throttle(rate)
  await page.until(isHeld, timeout)
  const taken = profile ? (await page.call('Profiler.stop')).profile : null
  // A frame more, so that the picture is the one the attributes were read from
  await sleep(150)
  const picture = await page.shot(name ? `${shots}${name}.png` : undefined)
  const read = await page.attributes()
  const spans = record ? await page.evaluate('({ held: window.heldWhen, spans: Array.from(window.spans.subarray(0, 3 * window.spanCount)) })') : null
  await page.throttle(1)
  const log = page.log.filter((line) => /^(exception|log error|error)/.test(line) && !/favicon|404/.test(line))
  return { read, picture, log, spans, profile: taken, markAt }
}

// The frames of a run to a hold, each with the tick it drew: counted back from the hold at sixty ticks a second.
// The callbacks of one frame are one frame, from the first's beginning to the last's end: the renderer keeps a
// callback of its own beside the game's. The frames of the first sixty ticks are passed over, as the read-out
// passes over the first sixty frames, and so is the frame of the hold itself, in which the read-out is written
function framesOf(got, tick) {
  const frames = []
  let last = null
  let lastNow = -1
  for (let place = 0; place < got.spans.length; place += 3) {
    const now = got.spans[place]
    const begun = got.spans[place + 1]
    const took = got.spans[place + 2]
    if (begun + took > got.held - 1) break
    if (last && now === lastNow) {
      last.took = begun + took - last.begun
      continue
    }
    lastNow = now
    const drew = Math.round(tick - (got.held - begun) * 0.06)
    last = drew >= 60 ? { begun, took, tick: drew } : null
    if (last) frames.push(last)
  }
  return frames
}
const longest = (frames, many = 1) => frames.toSorted((a, b) => b.took - a.took).slice(0, many)

// The kinds of cue the rules queue within three ticks of a tick, each marked where the run had queued none of
// its kind before: a frame that draws a thing for the first time builds what draws it
function cuesNear(cues, tick) {
  const kinds = new Set()
  for (let when = Math.max(0, tick - 3); when <= tick + 3; when++) for (const kind of cues[when] ?? []) kinds.add(kind)
  const before = cues.slice(0, Math.max(0, tick - 3))
  return [...kinds].map((kind) => (before.some((set) => set?.has(kind)) ? kind : `${kind} (the run's first)`)).join(', ') || 'none'
}
const said = (frame) => `${round(frame.took, 1)} ms at tick ${frame.tick}`

// A CPU profile's samples, each with the page's time it was taken at, the milliseconds it stands for and the
// function that was running. A sample stands for the time since the one before it, and for no more than a
// millisecond: where the profile holds none for a while, as between frames, that time is no function's
function samplesOf(profile, markAt) {
  const names = new Map(profile.nodes.map((node) => [node.id, `${node.callFrame.functionName || '(anonymous)'}${node.callFrame.url ? ` ${node.callFrame.url.replace(/\?.*$/, '').replace(/^.*\//, '')}` : ''}`]))
  let time = profile.startTime
  const samples = profile.samples.map((id, place) => {
    time += profile.timeDeltas[place]
    return { time: time / 1000, weight: Math.min(1, profile.timeDeltas[place] / 1000), name: names.get(id) }
  })
  const mark = samples.find((sample) => sample.name.startsWith('hordesMark'))
  if (!mark) throw new Error('The profile holds no sample of the marker, so its clock cannot be set against the page')
  const offset = mark.time - markAt
  for (const sample of samples) sample.time -= offset
  return samples
}

// A span of known work, for a page to time: so many square roots
const known = `
  window.work = (n) => { let sum = 0; for (let i = 0; i < n; i++) sum += Math.sqrt(i * 1.0001); return sum }
  // The work back to back, each span timed: the mean and the worst
  window.tight = (n, times) => {
    let total = 0, worst = 0, keep = 0
    for (let time = 0; time < times; time++) { const from = performance.now(); keep += work(n); const took = performance.now() - from; total += took; if (took > worst) worst = took }
    return { mean: total / times, worst, keep: keep > 0 }
  }
  // The work as the game's frame has it and times it: a frame takes as many ticks as its seconds hold, each a
  // span of the work, and then a span for the drawing; the first sixty frames are passed over
  window.framed = (tickWork, drawWork, frames) => new Promise((done) => {
    let last = performance.now(), owed = 0, count = 0, stepSum = 0, stepCount = 0, stepWorst = 0, frameSum = 0, frameCount = 0, frameWorst = 0, keep = 0
    const started = performance.now()
    const frame = (now) => {
      const begun = performance.now()
      owed += Math.min(0.25, (now - last) / 1000)
      last = now
      let ticks = 0
      const stepped = performance.now()
      while (owed >= 1 / 60) { keep += work(tickWork); owed -= 1 / 60; ticks++ }
      if (ticks > 0 && count >= 60) { const each = (performance.now() - stepped) / ticks; stepSum += each * ticks; stepCount += ticks; if (each > stepWorst) stepWorst = each }
      keep += work(drawWork)
      if (count >= 60) { const took = performance.now() - begun; frameSum += took; frameCount++; if (took > frameWorst) frameWorst = took }
      if (++count < frames) requestAnimationFrame(frame)
      else done({ step: [stepSum / stepCount, stepWorst], frame: [frameSum / frameCount, frameWorst], frames: frameCount / ((performance.now() - started) / 1000), keep: keep > 0 })
    }
    requestAnimationFrame(frame)
  })
`

// Two pictures row by row: for each row its mean difference a channel, and the share of its pixels that differ
// by more than 24 on any channel, plain and edge-aware. The edge-aware share is counted as the driver's own
// compare counts it: such a pixel only where, on some channel, its value in one picture lies more than 24
// outside the range the other spans over the three by three pixels around its place, read both ways
const byRow = `
  window.rowsOf = async (a, b) => {
    const read = async (png) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + png
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(image, 0, 0)
      return context.getImageData(0, 0, image.width, image.height)
    }
    const [one, two] = [await read(a), await read(b)]
    const { width, height } = one
    const outside = (own, other, x, y) => {
      const at = (y * width + x) * 4
      for (let c = 0; c < 3; c++) {
        let low = 255
        let high = 0
        for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) {
          for (let i = Math.max(0, x - 1); i <= Math.min(width - 1, x + 1); i++) {
            const value = other.data[(j * width + i) * 4 + c]
            if (value < low) low = value
            if (value > high) high = value
          }
        }
        if (own.data[at + c] > high + 24 || own.data[at + c] < low - 24) return true
      }
      return false
    }
    const means = []
    const shares = []
    const edges = []
    for (let y = 0; y < height; y++) {
      let total = 0
      let differ = 0
      let edge = 0
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 4
        let worst = 0
        for (let c = 0; c < 3; c++) { const d = Math.abs(one.data[at + c] - two.data[at + c]); total += d; if (d > worst) worst = d }
        if (worst > 24) { differ++; if (outside(one, two, x, y) || outside(two, one, x, y)) edge++ }
      }
      means.push(total / (width * 3))
      shares.push(differ / width)
      edges.push(edge / width)
    }
    return { means, shares, edges }
  }
`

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
  if (parts.has('throttle')) {
    // Before a throttled time is read: the throttle against a span of known work, back to back and once a
    // frame, on a blank page; then on the game's own page, beside what its read-out says of the frame and step
    const page = await chrome.page()
    await page.evaluate(known)
    const sizes = [20000, 400000, 4000000]
    for (const rate of [1, 4, 1, 4]) {
      await page.throttle(rate)
      const tight = []
      for (const size of sizes) tight.push(round((await page.evaluate(`tight(${size}, ${size > 1e6 ? 30 : 300})`)).mean))
      const framed = []
      for (const [tick, draw] of [[20000, 100000], [400000, 400000]]) {
        const got = await page.evaluate(`framed(${tick}, ${draw}, 300)`)
        framed.push(`a tick of ${tick} and a drawing of ${draw}: step ${round(got.step[0])}, frame ${round(got.frame[0])}, at ${round(got.frames, 1)} frames a second`)
      }
      values[`throttle-blank-${rate}-${rows.length}`] = { tight, framed }
      row(`known work on a blank page${rate > 1 ? `, CPU throttled ${rate} times` : ''}`, 'either', `back to back, ms for ${sizes.join(', ')} square roots: ${tight.join(', ')}; once a frame, ${framed.join('; ')}`, null)
    }
    await page.throttle(1)
    await page.close()
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4, 1, 4]) {
        const tab = await chrome.page()
        await tab.goto(`${base}?${at(840)}${flag}${rate > 1 ? '&tier=phone' : ''}`, 'document.querySelector("#stage")?.dataset.backend')
        await tab.throttle(rate)
        await tab.evaluate(known)
        await tab.evaluate('window.frames = 0; window.since = performance.now(); (function count() { window.frames++; requestAnimationFrame(count) })()')
        await tab.until(isHeld, 240000)
        const frames = await tab.evaluate('window.frames / ((performance.now() - window.since) / 1000)')
        const read = await tab.attributes()
        const proof = await tab.evaluate('tight(400000, 100)')
        values[`throttle-game-${backend}-${rate}-${rows.length}`] = { frame: read.frameMs, step: read.stepMs, frames, proof }
        row(`the game's page to tick 840${rate > 1 ? `, CPU throttled ${rate} times` : ''}`, backend, `data-frame-ms ${JSON.stringify(read.frameMs)}, data-step-ms ${JSON.stringify(read.stepMs)} (mean, worst), ${round(frames, 1)} frames a second; 400000 square roots back to back on that page ${round(proof.mean)} ms`, null)
        await tab.close()
      }
    }
  }

  if (parts.has('holds')) {
    // The two ticks the level's test names, each plain and as the phone's stand-in has it. Each load is read by
    // the tier it draws at. The units and the shots drawn are those the rules hold, and so are the bodies of
    // every skin that holds no more than the tier's instances. A skin that holds more draws fewer: at most the
    // tier's instances, and more than half of that, since its far band then draws one row of every few and the
    // few are no more than fit them. No band's near part passes the cap the tier sets for it. Each
    // load names its own worst frame, by the tick it drew and what the rules queued there. The stand-in is then
    // read: a mean is the larger of the throttled read-out and four times the plain read-out of a busy load, one
    // that burns a few milliseconds at the start of every frame so that its thread never idles, since an idle
    // page runs a short span a half to a third as fast as the same work back to back. The busy load names the
    // phone's tier, as the throttled one does, and its frame is taken less what it burned. The worst frame is
    // the throttled load's. The plain loads above, which idle, are read against no line
    const burn = 8
    // The bodies the rules hold at a tick for each skin that draws them: one skin for each of the cast, and its
    // second for those of them marked
    const skinsAt = (tick) => {
      const run = createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, pilot: true })
      while (run.tick < tick && !run.result) run.advance(tickLength, { steer: 0, pace: 0 })
      const bodies = run.world.bodies
      const held = new Map()
      for (let body = 0; body < bodies.count; body++) {
        const skin = `${bodies.type[body]}${bodies.state[body * 4 + 2] !== 0 ? ', marked' : ''}`
        held.set(skin, (held.get(skin) ?? 0) + 1)
      }
      return [...held.values()].sort((one, other) => other - one)
    }
    const page = await chrome.page()
    for (const [backend, flag] of backends) {
      for (const [tick, what] of [[full, 'the mass first draws 1,500 units, the horde standing'], [nearest, 'the horde stands nearest the mass']]) {
        const expected = heldAt(tick)
        const skins = skinsAt(tick)
        for (const rate of [1, 4]) {
          const one = await visit(page, `${at(tick)}${flag}${rate > 1 ? '&tier=phone' : ''}`, { name: rate === 1 ? `hold-${tick}-${backend}` : undefined, rate, record: true })
          const read = one.read
          const tier = qualityOf(read.tier)
          const cap = tier.bands.nearCap
          const most = tier.instances
          // The fewest and the most bodies the tier draws of those the rules hold: the two are the rules' own
          // count wherever no skin holds more than the tier's instances
          const least = sum(skins.map((held) => (held > most ? Math.floor(most / 2) + 1 : held)))
          const top = sum(skins.map((held) => Math.min(held, most)))
          const frames = framesOf(one.spans, tick)
          const worst = longest(frames, 3)
          values[`hold-${tick}-${backend}-${rate}`] = { ...read, worstFrames: worst, framesOver8: frames.filter((frame) => frame.took > 8).length }
          const drawn = Object.fromEntries(Object.entries(read.instances).map(([crowd, bands]) => [crowd, sum(bands)]))
          const matches = read.backend === backend && read.tick === expected.tick && read.count === expected.count && drawn.units === expected.units && drawn.bodies >= least && drawn.bodies <= top && drawn.shots === expected.shots
          const capped = Object.values(read.instances).every((bands) => bands[0] <= cap)
          row(
            `tick ${tick}, where ${what}${rate > 1 ? ', CPU throttled 4 times' : ''}`,
            backend,
            `count ${read.count}; data-instances ${JSON.stringify(read.instances)}, in all ${JSON.stringify(drawn)} against the rules' ${JSON.stringify({ units: expected.units, bodies: expected.bodies, shots: expected.shots })}${Number.isFinite(most) ? `, whose bodies stand ${skins.join(', ')} to a skin, of which the ${read.tier} tier draws at most ${most} a skin and more than half of that where a skin holds more: from ${least} to ${top} bodies` : ''}; the near band at most ${Math.max(...Object.values(read.instances).map((bands) => bands[0]))} of a cap of ${cap}; triangles of the three crowds, counted from those instances and each plain shape (a unit ${shape.units}, a body ${shape.bodies}, a shot ${shape.shots}, a card ${card}; bodies of the other shape ${expected.marked}): ${triangles(read.instances)}, and ${unbanded(read.instances)} with no bands; data-step-ms ${JSON.stringify(read.stepMs)}, data-frame-ms ${JSON.stringify(read.frameMs)} (mean, worst, over the run to the hold); the longest frames, each callback timed from outside the game: ${worst.map(said).join(', ')}; the rules' cues within three ticks of the longest: ${cuesNear(expected.cues, worst[0].tick)}; frames over 8 ms: ${frames.filter((frame) => frame.took > 8).length} of ${frames.length}; draws ${JSON.stringify(read.draws)}${one.log.length > 0 ? `; logged: ${one.log.join(' / ')}` : ''}`,
            matches && capped && one.log.length === 0,
          )
        }
        const busy = (await visit(page, `${at(tick)}${flag}&tier=phone&load=${burn}`)).read
        values[`hold-${tick}-${backend}-busy`] = busy
        const slow = values[`hold-${tick}-${backend}-4`]
        const busyFrame = busy.frameMs[0] - burn
        const step = Math.max(4 * busy.stepMs[0], slow.stepMs[0])
        const frame = Math.max(4 * busyFrame, slow.frameMs[0])
        const readBack = busy.backend === backend && busy.tier === 'phone' && slow.backend === backend && slow.tier === 'phone' && busy.tick === expected.tick
        row(
          `the phone's stand-in at tick ${tick}`,
          backend,
          `the step's mean ${round(step)} ms (four times the busy load's ${busy.stepMs[0]}, throttled ${slow.stepMs[0]})${tick === full ? ' against a line of 8' : ''}; the frame's mean ${round(frame)} ms (four times the busy load's ${round(busyFrame)}, its read-out ${busy.frameMs[0]} less the ${burn} ms it burned; throttled ${slow.frameMs[0]}) against 16.7; the worst frame ${slow.frameMs[1]} ms throttled (the busy load's ${round(busy.frameMs[1] - burn)} less the burn) against 33; read back: backend ${busy.backend} and ${slow.backend}, tier ${busy.tier} and ${slow.tier}, the busy load held at tick ${busy.tick}`,
          readBack && (tick !== full || step <= 8) && frame < 16.7 && slow.frameMs[1] < 33,
        )
      }
    }
    await page.close()
  }

  if (parts.has('worst')) {
    // What each hold's worst frame is: the same loads again with a CPU profile taken beside the frames' times, a
    // sample each fifth of a millisecond. The worst frame's samples say what ran in it, a collection among them
    // by the engine's own name for one; and every collection of the run is set against the frame it fell in, or
    // between two
    const page = await chrome.page()
    for (const [backend, flag] of backends) {
      for (const tick of [full, nearest]) {
        const expected = heldAt(tick)
        for (const rate of [1, 4]) {
          const one = await visit(page, `${at(tick)}${flag}${rate > 1 ? '&tier=phone' : ''}`, { rate, record: true, profile: true })
          await page.call('Profiler.disable')
          const frames = framesOf(one.spans, tick)
          const samples = samplesOf(one.profile, one.markAt)
          const within = (frame) => samples.filter((sample) => sample.time >= frame.begun && sample.time <= frame.begun + frame.took)
          const frameAt = (time) => frames.find((frame) => time >= frame.begun && time <= frame.begun + frame.took)
          const isCollection = (sample) => sample.name.startsWith('(garbage collector)')
          const [worst, ...next] = longest(frames, 4)
          // What ran in a frame: a sample that is the frame's first stands for no more than the frame had run
          // by then
          const ranIn = (frame) => {
            const tally = new Map()
            for (const sample of within(frame)) tally.set(sample.name, (tally.get(sample.name) ?? 0) + Math.min(sample.weight, sample.time - frame.begun))
            return [...tally.entries()].toSorted((a, b) => b[1] - a[1])
          }
          const listed = (ran, many) => ran.slice(0, many).map(([name, took]) => `${name} ${round(took, 2)}`).join(', ') || 'no sample'
          const collectedIn = (ran) => round(ran.find(([name]) => name.startsWith('(garbage collector)'))?.[1] ?? 0, 2)
          const ran = ranIn(worst)
          const collected = collectedIn(ran)
          // The run's collections: samples of the collector one after another, with no gap between them, are
          // one collection, set against the frame it began in
          const collections = []
          const begins = frames[0].begun
          for (let place = 0; place < samples.length; place++) {
            const sample = samples[place]
            if (!isCollection(sample) || sample.time < begins) continue
            const last = collections.at(-1)
            if (last && place === last.end + 1 && sample.time - last.until < 1) {
              last.end = place
              last.until = sample.time
              last.took += sample.weight
            } else {
              const frame = frameAt(sample.time)
              collections.push({ time: sample.time, until: sample.time, end: place, took: frame ? Math.min(sample.weight, sample.time - frame.begun) : sample.weight, frame })
            }
          }
          const gaps = one.profile.timeDeltas.toSorted((a, b) => a - b)
          // Collections counted, with those that began inside a frame and the longest of them
          const counted = (list) => {
            const inFrames = list.filter((collection) => collection.frame)
            const longestIn = inFrames.toSorted((a, b) => b.took - a.took)[0]
            return { count: list.length, ms: round(sum(list.map((collection) => collection.took)), 1), inFrames: inFrames.length, longestIn, text: `${list.length}, ${round(sum(list.map((collection) => collection.took)), 1)} ms in all, ${inFrames.length} of them inside a frame${longestIn ? `, the longest of those ${round(longestIn.took, 2)} ms in a frame of ${said(longestIn.frame)}` : ''}` }
          }
          const whole = counted(collections)
          // The stretch in which the mass draws its fifteen hundred units: from the first of the two ticks on
          const from = frames.find((frame) => frame.tick >= full)?.begun ?? Infinity
          const late = tick > full ? counted(collections.filter((collection) => collection.time >= from)) : null
          const others = next.map((frame) => {
            const its = ranIn(frame)
            return { frame, cues: cuesNear(expected.cues, frame.tick), ran: its.slice(0, 6), collected: collectedIn(its) }
          })
          values[`worst-${tick}-${backend}-${rate}`] = { read: one.read, worst, ran: ran.slice(0, 12), collected, collections: whole, late, others }
          row(
            `the worst frame of the run to tick ${tick}${rate > 1 ? ', CPU throttled 4 times' : ''}, with a CPU profile beside it`,
            backend,
            `${said(worst)} (the read-out's worst ${one.read.frameMs[1]}, its mean ${one.read.frameMs[0]}); the rules' cues within three ticks: ${cuesNear(expected.cues, worst.tick)}; what ran in it, ms by the profile: ${listed(ran, 6)}; a collection in it: ${collected > 0 ? `${collected} ms` : 'none'}; the profile's samples ${samples.length}, ${round(gaps[gaps.length >> 1] / 1000, 2)} ms apart by the median; the run's collections: ${whole.text}${late ? `; of them from tick ${full} on, with the mass at 1,500 units: ${late.text}` : ''}; the next longest frames: ${others.map((other) => `${said(other.frame)} (cues ${other.cues}; ${listed(other.ran, 3)}; a collection ${other.collected > 0 ? `${other.collected} ms` : 'none'})`).join(' / ')}`,
            null,
          )
        }
      }
    }
    await page.close()
  }

  if (parts.has('sizes')) {
    // The frame's time against the size of the horde, with the bands and without them, held after the turn with
    // the horde on the move. The rules lay only as many bodies as the address allows. The read-out times the
    // page's own work to the end of the render call and not the graphics card's, so what the bands save is given
    // as triangles too, counted from the instances each band draws; the times are reported, and judged nowhere
    const page = await chrome.page()
    const tick = 2700
    for (const [backend, flag] of backends) {
      for (const horde of [0, 2000, 6400]) {
        const found = {}
        for (const bands of ['on', 'off']) {
          const one = await visit(page, `${at(tick)}${flag}&horde=${horde}${bands === 'off' ? '&bands=off' : ''}`)
          found[bands] = one.read
          values[`size-${backend}-${horde}-${bands}`] = one.read
        }
        const bodies = sum(found.on.instances.bodies)
        // What a step sends of the bodies' rows: twelve floats a row
        row(
          `frame against horde size at tick ${tick}: ${bodies} bodies standing of ${horde === 6400 ? 'the whole level' : `a cap of ${horde}`}`,
          backend,
          `bands on: data-frame-ms ${JSON.stringify(found.on.frameMs)}, step ${JSON.stringify(found.on.stepMs)}, instances by band ${JSON.stringify(found.on.instances)}, triangles of the three crowds ${triangles(found.on.instances)}; bands off: data-frame-ms ${JSON.stringify(found.off.frameMs)}, step ${JSON.stringify(found.off.stepMs)}, instances ${JSON.stringify(found.off.instances)}, triangles ${triangles(found.off.instances)}; the bands save ${triangles(found.off.instances) - triangles(found.on.instances)} triangles, counted from the instances and each plain shape (a unit ${shape.units}, a body ${shape.bodies}, a shot ${shape.shots}, a card ${card}); the bodies' rows sent a step ${round((bodies * 48) / 1024, 1)} KiB`,
          null,
        )
      }
    }
    await page.close()
  }

  if (parts.has('rows')) {
    // The picture with the bands against the picture without them, row by row, read as two backends' pictures
    // are: each row by its mean and by its share counted edge-aware, against its own floor, which is the same
    // moment loaded twice with the bands. A row differs where its mean passes the floor's by more than 4 or its
    // edge-aware share the floor's share by more than a fiftieth, 25.6 pixels of a row 1,280 across, since a
    // hundredth of one row is a few far bodies' outlines; and it is the same where neither passes it by
    // more than 1 and a thousandth. A row between the two is unsettled, and the moment is then taken again from
    // fresh loads. The plain share is given beside them. With saved among the parts, the pictures of the last
    // run are read again and no page is loaded
    const bench = await chrome.page()
    await bench.evaluate(byRow)
    const compare = (a, b) => bench.evaluate(`rowsOf(${JSON.stringify(a)}, ${JSON.stringify(b)})`)
    const mean = (list) => sum(list) / list.length
    const some = (list) => (list.length > 0 ? ` (${list.slice(0, 16).join(', ')}${list.length > 16 ? ', and more' : ''})` : '')
    const greatest = (list, floors) => list.reduce((best, _, y) => (list[y] - floors[y] > list[best] - floors[best] ? y : best), 0)
    // One reading of three pictures: with the bands, with them again, and without them
    const reading = async (on, again, off) => {
      const floor = await compare(on, again)
      const found = await compare(on, off)
      const whole = await chrome.compare(on, off)
      const wholeFloor = await chrome.compare(on, again)
      const differ = []
      const unsettled = []
      for (let y = 0; y < found.means.length; y++) {
        const overMean = found.means[y] - floor.means[y]
        const overShare = found.edges[y] - floor.shares[y]
        if (overMean > 4 || overShare > 0.02) differ.push(y)
        else if (overMean > 1 || overShare > 0.001) unsettled.push(y)
      }
      // The rows' own numbers come to what the driver's compare gives for the whole picture, or the two count
      // differently
      const agrees = Math.abs(mean(found.means) - whole.mean) < 1e-6 && Math.abs(mean(found.shares) - whole.share) < 1e-9 && Math.abs(mean(found.edges) - whole.edge) < 1e-9
      const byMean = greatest(found.means, floor.means)
      const byEdge = greatest(found.edges, floor.shares)
      const byShare = greatest(found.shares, floor.shares)
      const text = `rows that differ ${differ.length}${some(differ)}; unsettled ${unsettled.length}${some(unsettled)}; the same ${found.means.length - differ.length - unsettled.length}; the greatest of any row over its floor: mean ${round(found.means[byMean])} over ${round(floor.means[byMean])} (row ${byMean}), edge-aware share ${round(found.edges[byEdge], 5)} over a floor's share of ${round(floor.shares[byEdge], 5)} (row ${byEdge}), plain share ${round(found.shares[byShare], 5)} over ${round(floor.shares[byShare], 5)} (row ${byShare}); the whole picture: mean ${round(whole.mean)}, edge-aware share ${round(whole.edge, 5)}, plain share ${round(whole.share, 5)}, over a floor of mean ${round(wholeFloor.mean)}, share ${round(wholeFloor.share, 5)}; the rows come to the driver's own compare of the whole: ${agrees}`
      const kept = { differ, unsettled, agrees, means: found.means.map((one) => round(one)), edges: found.edges.map((one) => round(one, 5)), shares: found.shares.map((one) => round(one, 5)), floorMeans: floor.means.map((one) => round(one)), floorShares: floor.shares.map((one) => round(one, 5)) }
      return { differ, unsettled, agrees, text, kept }
    }
    for (const [tick, what] of [[settled, 'squads in the far band before the turn'], [nearest, 'the horde nearest, after the turn']]) {
      for (const [backend, flag] of backends) {
        const takes = []
        let instances = null
        for (const take of ['', '-retake']) {
          const names = ['bands', 'bands-again', 'no-bands'].map((name) => `rows-${tick}-${backend}-${name}${take}`)
          let pictures
          if (parts.has('saved')) pictures = names.map((name) => load(`${shots}${name}.png`))
          else {
            const tabs = [await chrome.page(), await chrome.page(), await chrome.page()]
            const seen = await Promise.all(tabs.map((tab, place) => visit(tab, `${at(tick)}${flag}${place === 2 ? '&bands=off' : ''}`, { name: names[place] })))
            for (const tab of tabs) await tab.close()
            pictures = seen.map((one) => one.picture)
            instances = seen[0].read.instances
          }
          takes.push(await reading(...pictures))
          if (parts.has('saved') || takes.at(-1).unsettled.length === 0) break
        }
        const [first, second] = takes
        const stays = second ? first.unsettled.filter((y) => second.unsettled.includes(y) || second.differ.includes(y)) : []
        values[`rows-${tick}-${backend}`] = { first: first.kept, second: second?.kept ?? null, stays }
        row(
          `bands against no bands at tick ${tick}, ${what}, by row${parts.has('saved') ? ', the saved pictures read again' : ''}`,
          backend,
          `${first.text}${second ? `; taken again from fresh loads: ${second.text}; rows unsettled the first time and not the same the second: ${stays.length}${some(stays)}` : ''}${instances ? `; instances with bands ${JSON.stringify(instances)}` : ''}`,
          takes.every((take) => take.differ.length === 0 && take.agrees),
        )
      }
    }
    await bench.close()
  }

  if (parts.has('heap')) {
    // What a pilot run makes on the heap under src/, by layer and by function: thirty seconds from its first
    // second, with the horde standing; twenty from its thirty-eighth, with the mass at fifteen hundred units and
    // the horde woken and on the move; and two seconds of each with every allocation kept, so that a sample's
    // size is the size of what was made: a number the engine boxed is twelve bytes. The windows of every
    // allocation open and shut on the run's own ticks, and the same span is then taken again in a second run on
    // the same page load. Any other size passes only where its function's body allocates nothing, or where it is
    // absent from the second run's span. One that neither passes fails where it comes back in one function at a
    // tenth of the ticks or more, which is something the code makes, or where it lies in the rules, the scale or
    // the game; otherwise it is reported, for a reader to trace to three
    const layer = (url) => (/\/src\/core\/rules\//.test(url) ? 'rules' : /\/src\/core\/render\//.test(url) ? 'render' : /\/src\/core\/(shell|input)\//.test(url) ? 'shell' : /\/src\//.test(url) ? 'other src' : null)
    const page = await chrome.page()
    for (const [backend, flag] of backends) {
      for (const [from, seconds, interval] of [
        [1, 30, 1024],
        [38, 20, 1024],
        [10, 2, 1],
        [40, 2, 1],
      ]) {
        await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector(".count") && !document.querySelector(".count").hidden')
        if (interval === 1) {
          await page.until(watcher)
          const [opens, shuts] = [from * 60, (from + seconds) * 60]
          const first = await everyAllocation(page, 1, opens, shuts)
          await page.evaluate(secondRun)
          const second = await everyAllocation(page, 2, opens, shuts)
          const ticks = first.shut - first.opened
          const sums = {}
          for (const sample of first.samples) if (layer(sample.url)) sums[layer(sample.url)] = (sums[layer(sample.url)] ?? 0) + sample.size
          const perTick = Object.fromEntries(Object.entries(sums).map(([where, bytes]) => [where, round(bytes / ticks, 1)]))
          const spans = [first, second].map((one) => [one.opened, one.shut])
          const onTicks = spans.every(([opened, shut]) => opened >= opens && opened - opens <= 2 && shut >= shuts && shut - shuts <= 2)
          const reading = await judged(oddOf(first.samples, layer), oddOf(second.samples, layer), (sample) => sample.count >= ticks / 10)
          values[`heap-${backend}-${from}-${seconds}-${interval}`] = { perTick, spans, read: reading.read, secondOnly: reading.others }
          row(
            `heap: every allocation from tick ${opens} to ${shuts} of a pilot run, and the same span of a second run on the same page load`,
            backend,
            `the windows held ticks ${spans.map(([opened, shut]) => `${opened} to ${shut}`).join(' and ')}; bytes a tick under src/ ${JSON.stringify(perTick)}; samples under src/ other than twelve bytes: ${reading.text}`,
            onTicks ? reading.pass : false,
          )
          continue
        }
        await sleep(from * 1000)
        const samples = await page.heap(seconds, interval)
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
        const functions = [...named.entries()].sort((a, b) => b[1] - a[1]).map(([key, bytes]) => [key, round(bytes / ticks, 1)])
        values[`heap-${backend}-${from}-${seconds}-${interval}`] = { perTick, functions }
        row(`heap: ${seconds} s of a pilot run, from its second ${from}, a sample each ${interval} bytes`, backend, `bytes a tick under src/ ${JSON.stringify(perTick)}; functions: ${functions.slice(0, 12).map(([key, bytes]) => `${key} ${bytes}`).join('; ') || 'none'}`, null)
      }
    }
    await page.close()
  }
  if (parts.has('labels')) {
    // A blocker's label is its remaining count. The drawer of the blockers is driven here, in Node, with
    // stand-ins for what the stage hands it, and is asked what it has written over each blocker as the rules wear
    // it down, break it and tie it again. The page cannot say: a label is glyphs in a buffer, and the read-out
    // holds no label's text. Nor can a test beside the drawer, since a test may reach no package and the drawer
    // draws with three
    //
    // The labels a drawer is handed, kept as the stage's own keep them: a label starts hidden and says nothing
    // until it is written, and room that is given back is handed out again as it was left
    const spare = []
    const live = new Set()
    const room = {
      add() {
        const label = spare.pop() ?? {
          text: '',
          opacity: 0,
          at: [NaN, NaN, NaN],
          told: 0,
          word: (text) => void ((label.text = text), label.told++),
          number: (value) => void ((label.text = String(Math.round(value))), label.told++),
          place: (s, x, height) => void (label.at = [s, x, height]),
          show: (opacity) => void (label.opacity = opacity),
          free: () => void ((label.text = ''), (label.opacity = 0), live.delete(label), spare.push(label)),
        }
        // What it is told is counted from when it is handed out
        label.told = 0
        live.add(label)
        return label
      },
    }
    const scene = new Scene()
    const play = { alpha: 0, centre: { s: 0, x: 0, lastS: 0, lastX: 0 } }
    const failed = []
    let look = null
    const drawer = blockersDrawer({ scene, play, events: { ready() {}, failed: (name) => failed.push(name) }, look: () => look, drawers: { labels: room } })
    const take = (run) => {
      look = run && { palette: { blocker: '#8a6f4d' }, level: run.level, shape: flat.shape({ kind: 'flat' }, run.level.play.strip, flat.tuning) }
      drawer.take({ run, sequence: null, look: null, variant: null, options: { tier: 'full', bands: true, reduceMotion: false, debug: false, measure: false, without: null } })
    }
    // A frame after a step, drawn so far past it
    const draw = (run, alpha = 0) => {
      Object.assign(play.centre, run.world.centre)
      play.alpha = alpha
      drawer.draw({ tick: run.tick, alpha, stepped: true })
    }
    const step = (run, ticks = 1) => {
      for (let tick = 0; tick < ticks; tick++) run.advance(tickLength, { steer: 0, pace: 0 })
      draw(run)
    }
    // The labels that stand over a place of the strip, and what the one over each blocker shows: nothing while it
    // is hidden. A blocker with no label of its own, or with more than one, is said so
    const over = (s, x) => [...live].filter((label) => label.at[0] === s && label.at[1] === x && label.at[2] > 0)
    const shown = (run) =>
      run.world.blockers.map((blocker) => {
        const found = over(blocker.s, blocker.x)
        return found.length === 1 ? (found[0].opacity > 0 ? found[0].text : '') : `${found.length} labels`
      })
    // What is left of each blocker by the rules: its count, said as the next whole number up where it is not
    // whole, as a counted group's is, and nothing once it is broken
    const left = (run) => run.world.blockers.map((blocker) => (blocker.broken || blocker.count <= 0 ? '' : String(Math.ceil(blocker.count))))
    const same = (a, b) => a.length === b.length && a.every((one, place) => one === b[place])
    const quoted = (list) => list.map((one) => (one === '' ? 'nothing' : one)).join(', ')
    // What one label said from tick to tick, each thing once where it stood for several
    const told = (list) => list.filter((one, place) => place === 0 || one !== list[place - 1])
    const greenwood = () => createRun(level, { ...startOf(game, level, emptyProgress), seed: 1, pilot: true })

    // As laid, on the level itself
    const first = greenwood()
    take(first)
    const laid = shown(first)
    const data = level.play.blockers
    row(
      "a blocker's label says its count as laid: Greenwood's three, as its run is taken",
      'node',
      `the labels say ${quoted(laid)}; the level's blockers count ${data.map((one) => one.count).join(', ')}; labels in use ${live.size}; a prop on the scene for each of its two skins: ${scene.children.length}; each label stands over its own blocker, off the strip: ${first.world.blockers.every((blocker) => over(blocker.s, blocker.x).length === 1)}`,
      same(laid, data.map((one) => String(one.count))) && live.size === data.length && scene.children.length === 2 && failed.length === 0,
    )

    // Worn and broken, through the pilot's whole run: after every tick each label is read against the rules
    const spoken = data.map(() => [])
    const brokenAt = data.map(() => null)
    const wrong = []
    let after = 0
    const written = () => [...live].reduce((total, label) => total + label.told, 0)
    const before = written()
    while (!first.result && first.tick < 6000) {
      step(first)
      const [labels, rules] = [shown(first), left(first)]
      if (!same(labels, rules)) wrong.push(`tick ${first.tick}: ${quoted(labels)} against ${quoted(rules)}`)
      labels.forEach((one, place) => spoken[place].push(one))
      first.world.blockers.forEach((blocker, place) => {
        if (blocker.broken && brokenAt[place] === null) brokenAt[place] = first.tick
        if (brokenAt[place] !== null && labels[place] !== '') after++
      })
    }
    const each = spoken.map(told)
    const changes = sum(each.map((list) => list.length - 1))
    values.labels = { laid, said: each, brokenAt, ticks: first.tick, wrong }
    row(
      "a blocker's label follows its count down as it is worn: the pilot's run of Greenwood, read after every tick",
      'node',
      `${first.tick} ticks; ticks in which a label and the rules differ: ${wrong.length}${wrong.length > 0 ? ` (${wrong.slice(0, 3).join('; ')})` : ''}; the first blocker's label said ${quoted(each[0])}; the second's ${each[1].length} things, from ${each[1][0]} down to ${quoted(each[1].slice(-3))}; a label is written only when what it says changes: ${written() - before} writings for ${changes} changes`,
      wrong.length === 0 && each.every((list) => list.length > 2) && written() - before === changes,
    )
    row(
      "a blocker's label shows nothing once the blocker is broken",
      'node',
      `the blockers broke in ticks ${first.world.blockers.map((blocker) => blocker.since).join(', ')}; what each label shows at the run's end: ${quoted(shown(first))}; ticks from a break on in which its label showed anything: ${after}`,
      brokenAt.every((tick) => tick !== null) && after === 0 && same(shown(first), data.map(() => '')),
    )

    // Tied again. The one kind of set piece built, the fall, is done once it has fallen and is never armed again,
    // so the level is the rules' own small one over a table made here: a verb that wears the first blocker by half
    // a tick, and a set piece this check arms by hand
    const chip = { built: true, tuning: {}, act: (world, spec) => void (world.tick < spec.until && !world.blockers[0].broken ? (world.blockers[0].count -= 0.5) : 0) }
    const prop = { built: true, tuning: {}, step() {} }
    const small = (blockers, more = {}) =>
      createRun(levelWith({ gates: [], pickups: [], verb: { kind: 'chip', until: 8 }, blockers, ...more }), { seed: 1, kinds: { ...registered, verbs: { chip }, setPieces: { prop } } })
    const tied = small(
      [
        { count: 4, s: 30, x: 3.5, width: 0.5, frees: { setPieces: [0] }, again: true },
        { count: 7, s: 60, x: -3.5, width: 0.5 },
      ],
      { setPieces: [{ kind: 'prop', id: 'tree' }] },
    )
    take(tied)
    const wearing = [shown(tied)[0]]
    const amiss = []
    // So many ticks, each read as it is drawn
    const pass = (ticks) => {
      for (let tick = 0; tick < ticks; tick++) {
        step(tied)
        const [labels, rules] = [shown(tied), left(tied)]
        if (!same(labels, rules)) amiss.push(`tick ${tied.tick}: ${quoted(labels)} against ${quoted(rules)}`)
        wearing.push(labels[0])
      }
    }
    pass(12)
    const whenBroken = shown(tied)
    // The piece it freed acts, and stands armed again
    const piece = tied.world.setPieces[0]
    Object.assign(piece, { stage: 'acting', since: tied.tick })
    pass(5)
    const whileActing = shown(tied)
    Object.assign(piece, { stage: 'armed', since: tied.tick })
    pass(5)
    const again = shown(tied)
    const other = [...live].find((label) => label.at[0] === 60)
    row(
      'a blocker tied again shows its full count again: a blocker of 4 worn by half a tick, broken, and tied again once its set piece has acted and is armed',
      'node',
      `its label said ${quoted(told(wearing))}; broken, the two labels show ${quoted(whenBroken)}; while its piece acts ${quoted(whileActing)}; tied again ${quoted(again)}, the blocker standing at ${tied.world.blockers[0].count}; ticks in which a label and the rules differ: ${amiss.length}${amiss.length > 0 ? ` (${amiss.slice(0, 3).join('; ')})` : ''}; writings of the label over the blocker of 7, which nothing wore: ${other?.told}`,
      amiss.length === 0 && same(told(wearing), ['4', '3', '2', '1', '', '4']) && same(whenBroken, ['', '7']) && same(again, ['4', '7']) && other?.told === 1,
    )

    // A second run on the same stage. Greenwood's first run has ended with every label hidden; the small run
    // above was taken after it. Each run taken from here is new, and every label is read as it is taken
    const takes = []
    const second = greenwood()
    take(second)
    takes.push(['Greenwood again, after a run that broke every blocker', shown(second), left(second), live.size, scene.children.length])
    // Nothing has changed since the labels were last written, and they are written all the same
    const third = greenwood()
    take(third)
    takes.push(['and again at once, with no count changed', shown(third), left(third), live.size, scene.children.length])
    step(third, 1000)
    const worn = shown(third)
    const three = small([
      { count: 9, s: 40, x: 3.5, width: 0.5 },
      { count: 12, s: 80, x: -3.5, width: 0.5 },
      { count: 150, s: 120, x: 3.5, width: 0.5 },
    ])
    take(three)
    takes.push([`a level of three blockers, after Greenwood was played to tick ${third.tick}, where its labels showed ${quoted(worn)}`, shown(three), left(three), live.size, scene.children.length])
    const none = small([])
    take(none)
    takes.push(['a level with no blocker', shown(none), left(none), live.size, scene.children.length])
    const fourth = greenwood()
    take(fourth)
    takes.push(['Greenwood once more', shown(fourth), left(fourth), live.size, scene.children.length])
    take(null)
    takes.push(['no run', [], [], live.size, scene.children.length])
    row(
      'a second run taken on the same stage writes every label afresh',
      'node',
      `${takes.map(([what, labels, rules, inUse, props]) => `${what}: the labels show ${quoted(labels) || 'none'}, the rules hold ${quoted(rules) || 'none'}, labels in use ${inUse}, props on the scene ${props}`).join('; ')}; parts that failed to build: ${failed.length}`,
      takes.every(([, labels, rules, inUse]) => same(labels, rules) && inUse === rules.length) && takes.at(-1)[4] === 0 && takes[3][4] === 0 && failed.length === 0,
    )

    // A blocker that rides keeps its place ahead of the mass, and its label is carried with it between two steps
    const riding = small([{ count: 9, s: 12, x: 0, width: 3, rides: true }], { verb: { kind: 'chip', until: 0 } })
    take(riding)
    for (let tick = 0; tick < 30; tick++) riding.advance(tickLength, { steer: 0, pace: 0 })
    draw(riding, 0.25)
    const centre = riding.world.centre
    const drawn = centre.lastS + (centre.s - centre.lastS) * 0.25 + 12
    const carried = over(drawn, 0)
    row(
      'a blocker that rides carries its label with it between two steps',
      'node',
      `a quarter of a tick past tick ${riding.tick} the mass's centre is drawn at ${round(drawn - 12, 4)} and the blocker 12 ahead of it; labels standing there: ${carried.length}, saying ${quoted(carried.map((label) => (label.opacity > 0 ? label.text : '')))}; the step left the blocker at ${round(riding.world.blockers[0].s, 4)}`,
      carried.length === 1 && carried[0].text === '9' && carried[0].opacity > 0 && centre.s !== centre.lastS,
    )
    drawer.dispose()
  }
} finally {
  // Named for the parts run, so that a run of some parts keeps what a run of the others wrote
  const named = [...parts].join('-')
  writeFileSync(`${shots}table-${named}.md`, `| Check | Backend | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values-${named}.json`, JSON.stringify(values, null, 1))
  await chrome?.close()
}
