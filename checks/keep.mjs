// The checks of a look's tiles kept across the stage's take: what decides whether a laid set is kept, and what
// keeping it does to a retry, to a step down in play and to what the page holds. Each prints a row of one table,
// which is saved beside the screenshots, under checks/shots/keep/, with the values each row was read from.
//
//   node --experimental-strip-types checks/keep.mjs [base] [--label=<name>] [--release=<base>] [--variant=<id>] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given; the label
// names the table and the values, now unless given; release is a server of the last release's page, which the
// part release reads the pictures against; variant is the proof look's variant whose live tiles cost most to warm,
// measured by the part warm where it is not given. The parts are faults, warm, retry, tiers, same, step, level,
// cost, leak, lose, measure, heap and release, all of them unless some are named, and retake, run only where it is
// named. warm, retry, tiers, step, level, cost and heap time the page or read its heap, so they are run while
// nothing else is at work.
//
// faults plants a fault in a copy of the rule, src/core/render/keep.ts, for each row of its test, and runs the test
// against the copy: the row the fault is aimed at must fail. retry presses Retry on a lost run at the phone tier in
// every variant, plain and with the CPU throttled four times, taking once again a retry that passed the second on
// one wait for a build alone, and tiers presses it twice, plain, at each of the mid and the full tiers in the
// variant whose live tiles cost most. same holds a tick in a run begun by Retry against a fresh load. step lets the
// governor step down in play under a forced load. level presses Retry after that step down, and chooses a tier in
// the settings at a pause. cost times the frames of a run that stepped down against a run at that tier named in the
// address. leak presses Retry twenty times. release reads the pictures against the last release.
// retake reads, in Node alone, retries recorded with their builds and frames and saved under checks/shots/keep/ as
// values-stall-*.json, to show that the reading of a retry past the second, below, fails where it should. Nothing
// here records them and the repository holds none, so where they are missing its row says so.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { argv, execPath, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { stepsTo, tileTick } from '../src/core/canvas/loop.ts'
import { fixtureGame } from '../src/core/game/fixture.ts'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const option = (name) => {
  const found = given.find((one) => one.startsWith(`--${name}=`))
  if (!found) return null
  given.splice(given.indexOf(found), 1)
  return found.slice(name.length + 3)
}
const label = option('label') ?? 'now'
const release = option('release')
let costliest = option('variant')
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['faults', 'warm', 'retry', 'tiers', 'same', 'step', 'level', 'cost', 'leak', 'lose', 'measure', 'heap', 'release']
// Run only where named, since what it reads is not in the repository
const onlyNamed = ['retake']
for (const part of given) {
  if (all.includes(part) || onlyNamed.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${[...all, ...onlyNamed].join(', ')}`)
  exit(2)
}
const parts = new Set(given.length > 0 ? given : all)
const shots = fileURLToPath(new URL('./shots/keep/', import.meta.url))
mkdirSync(shots, { recursive: true })

const rows = []
const values = { label, base }
let failed = false
const row = (check, where, numbers, pass) => {
  if (pass === false) failed = true
  rows.push(`| ${check} | ${where} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

const backends = [
  ['webgpu', ''],
  ['webgl', '&webgl'],
]
const variants = ['night', 'dusk', 'aurora', 'storm']
// The tiles' names, the sky's first and the floor's second, as the proof look's parts ask for them
const tileNames = [
  ['sky', 0],
  ['floor', 1],
]
// What a forced load burns at the start of every frame, in milliseconds
const burn = 26

// Two pictures against a floor, as every file here reads them
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const told = (found, edge = false) => `mean ${round(found.mean)}, share ${round(found.share, 5)}${edge ? `, edge-aware ${round(found.edge, 5)}` : ''}`
const loud = (line) => /^(exception|log error|error|warning)/.test(line) && !line.includes('THREE.Clock') && !/favicon|status of 404/.test(line)
const mib = (bytes) => round(bytes / 2 ** 20, 3)
const mean = (list) => (list.length ? list.reduce((sum, one) => sum + one, 0) / list.length : NaN)

// ───── The run, here as the page plays it ─────

const level = fixtureGame.journeys[0].levels[0]
function played(pilot) {
  const run = createRun(level, { ...startOf(fixtureGame, level, emptyProgress), seed: 1, pilot })
  while (!run.result) run.advance(tickLength, { steer: 0, pace: 0 })
  return run.result
}
const piloted = played(true)
const worst = played('worst')
// A held tick as the address names it: a hundredth of a tick past it
const at = (tick) => round((tick + 0.01) / 60, 5)

// ───── The page ─────

// What every tab records from its start: the presses, each change of some of the read-out with the time it came,
// each frame's time and its work, the long tasks, each build of a pipeline or a program, each call that sends a
// canvas or a picture's bytes to the GPU, those that send an array texture's layers apart, and every texture the
// browser is asked to make, with its size and when it is let go. And a way to the renderer, through the page's own
// copy of React Three Fiber, for what it holds
const watcher = `
  window.kept = { presses: [], changes: [], uploads: { canvas: 0, data: 0, array: 0 }, long: [], builds: [], textures: [], memory: [] }
  if (globalThis.GPUDevice) for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const own = GPUDevice.prototype[name]; GPUDevice.prototype[name] = function (...rest) { window.kept.builds.push(performance.now()); return own.apply(this, rest) } }
  { const own = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (...rest) { window.kept.builds.push(performance.now()); return own.apply(this, rest) } }
  for (const press of ['pointerdown', 'keydown']) window.addEventListener(press, () => window.kept.presses.push(performance.now()), true)
  window.spans = new Float64Array(3 * 65536)
  window.spanCount = 0
  const ask = window.requestAnimationFrame.bind(window)
  window.askRaw = ask
  window.requestAnimationFrame = (callback) => ask((now) => {
    const begun = performance.now()
    callback(now)
    if (window.spanCount < 65536) { window.spans[3 * window.spanCount] = now; window.spans[3 * window.spanCount + 1] = begun; window.spans[3 * window.spanCount + 2] = performance.now() - begun; window.spanCount++ }
  })
  const watched = new Set(['data-screen', 'data-look', 'data-tier', 'data-lost-tick', 'data-resumed-tick', 'data-backend', 'data-result', 'data-held'])
  new MutationObserver((changes) => {
    const when = performance.now()
    for (const change of changes) if (change.target.id === 'stage' && watched.has(change.attributeName)) window.kept.changes.push([when, change.attributeName, change.target.getAttribute(change.attributeName)])
    for (const change of changes) if (change.target.classList?.contains('course-mass')) window.kept.changes.push([when, 'mark', change.target.style.left])
  }).observe(document, { attributes: true, subtree: true })
  try { new PerformanceObserver((list) => { for (const one of list.getEntries()) window.kept.long.push([one.startTime, one.duration]) }).observe({ type: 'longtask', buffered: true }) } catch {}
  const picture = (one) => typeof OffscreenCanvas !== 'undefined' && (one instanceof OffscreenCanvas || one instanceof HTMLCanvasElement || one instanceof ImageBitmap)
  if (globalThis.GPUQueue) {
    const copy = GPUQueue.prototype.copyExternalImageToTexture
    GPUQueue.prototype.copyExternalImageToTexture = function (source, ...rest) { if (picture(source?.source)) window.kept.uploads.canvas++; return copy.call(this, source, ...rest) }
    const write = GPUQueue.prototype.writeTexture
    GPUQueue.prototype.writeTexture = function (destination, ...rest) { window.kept.uploads.data++; if ((destination?.texture?.depthOrArrayLayers ?? 1) > 1) window.kept.uploads.array++; return write.call(this, destination, ...rest) }
  }
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const own = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...rest) { if (rest.some(picture)) window.kept.uploads.canvas++; return own.apply(this, rest) }
  }
  for (const name of ['texImage3D', 'texSubImage3D']) {
    const own = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...rest) { window.kept.uploads.data++; window.kept.uploads.array++; return own.apply(this, rest) }
  }
  // Each texture as [made, width, height, layers, mip levels, format, let go or -1]
  const ledger = new WeakMap()
  const note = (key, width, height, layers, mips, format) => { const record = [performance.now(), width, height, layers, mips, String(format), -1]; window.kept.textures.push(record); if (key) ledger.set(key, record) }
  const gone = (key) => { const record = key ? ledger.get(key) : null; if (record && record[6] < 0) record[6] = performance.now() }
  if (globalThis.GPUDevice) {
    const make = GPUDevice.prototype.createTexture
    GPUDevice.prototype.createTexture = function (descriptor) { const texture = make.call(this, descriptor); const size = descriptor.size; const [width, height, layers] = 'width' in size ? [size.width, size.height ?? 1, size.depthOrArrayLayers ?? 1] : [size[0], size[1] ?? 1, size[2] ?? 1]; note(texture, width, height, layers, descriptor.mipLevelCount ?? 1, descriptor.format); return texture }
    const destroy = GPUTexture.prototype.destroy
    GPUTexture.prototype.destroy = function () { gone(this); return destroy.call(this) }
  }
  {
    const own = WebGL2RenderingContext.prototype
    const states = new WeakMap()
    const state = (gl) => { let one = states.get(gl); if (!one) { one = { unit: 33984, bound: new Map() }; states.set(gl, one) } return one }
    const active = own.activeTexture
    own.activeTexture = function (unit) { state(this).unit = unit; return active.call(this, unit) }
    const bind = own.bindTexture
    own.bindTexture = function (target, texture) { const one = state(this); one.bound.set(one.unit * 65536 + target, texture); return bind.call(this, target, texture) }
    const bound = (gl, target) => { const one = state(gl); return one.bound.get(one.unit * 65536 + target) }
    const two = own.texStorage2D
    own.texStorage2D = function (target, levels, format, width, height) { note(bound(this, target), width, height, 1, levels, format); return two.call(this, target, levels, format, width, height) }
    const three = own.texStorage3D
    own.texStorage3D = function (target, levels, format, width, height, depth) { note(bound(this, target), width, height, depth, levels, format); return three.call(this, target, levels, format, width, height, depth) }
    const remove = own.deleteTexture
    own.deleteTexture = function (texture) { gone(texture); return remove.call(this, texture) }
  }
  window.renderer = async () => {
    const url = performance.getEntriesByType('resource').map((one) => one.name).find((name) => name.includes('/@react-three_fiber.js'))
    if (!url) return null
    const { _roots } = await import(url)
    for (const canvas of document.querySelectorAll('canvas')) { const root = _roots.get(canvas); if (root) return root.store.getState().gl }
    return null
  }
  window.memory = async () => { const gl = await window.renderer(); return gl ? { textures: gl.info.memory.textures, bytes: gl.info.memory.texturesSize, geometries: gl.info.memory.geometries } : null }
  // What the renderer holds, at every frame from now, as [when, the tier read out, textures, their bytes]
  window.track = async () => {
    const gl = await window.renderer()
    if (!gl) return false
    const record = () => { const memory = gl.info.memory; window.kept.memory.push([performance.now(), document.querySelector('#stage')?.dataset.tier, memory.textures, memory.texturesSize]); window.askRaw(record) }
    window.askRaw(record)
    return true
  }
`
const stage = 'document.querySelector("#stage")'
const settled = `${stage}?.dataset.held === "true" || ${stage}?.dataset.result`
const address = (query, on = base) => `${on}?fixture&seed=1&${query}`
const center = (selector) => `(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`
const sinceLastPress = (condition) => `window.kept.changes.some(([at, name, value]) => at > window.kept.presses.at(-1) && ${condition})`
const moved = sinceLastPress('name === "mark" && value !== "0%"')
const heldAgain = sinceLastPress('name === "data-held" && value === "true"')

let chrome = null
async function tab() {
  const page = await chrome.page()
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: watcher })
  return page
}
const tabs = []
// faults and retake are run in Node alone
const needsChrome = [...parts].some((part) => part !== 'faults' && part !== 'retake')
if (needsChrome) {
  chrome = await launch({ port: 9361 })
  for (let made = 0; made < 4; made++) tabs.push(await tab())
}

// A screenshot taken until two in a row agree, since headless Chrome now and then hands back a torn one
async function steady(page, path) {
  let last = await page.shot()
  for (let tries = 0; tries < 6; tries++) {
    await sleep(120)
    const next = await page.shot()
    if ((await chrome.compare(last, next)).mean === 0) {
      if (path) writeFileSync(path, Buffer.from(next, 'base64'))
      return next
    }
    last = next
  }
  throw new Error('No two screenshots in a row agreed')
}
// The page's DOM over the canvas hidden, so that a picture is the canvas's alone
const canvasAlone = 'document.head.append(Object.assign(document.createElement("style"), { textContent: "body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }" }))'
async function hold(page, url, name, timeout = 120000) {
  await page.goto(url, settled, timeout)
  await page.evaluate(canvasAlone)
  await sleep(250)
  const read = await page.attributes()
  const picture = name === null ? null : await steady(page, name ? `${shots}${name}.png` : undefined)
  return { read, picture, trouble: page.log.filter(loud), failed: [...page.failed] }
}
// Loads spread over the tabs, as many at once as there are tabs
async function spread(jobs) {
  const results = new Array(jobs.length)
  let next = 0
  await Promise.all(
    tabs.map(async (page) => {
      while (next < jobs.length) {
        const mine = next++
        results[mine] = await jobs[mine](page)
      }
    }),
  )
  return results
}
// A run held by the address, paused, and begun again by the pause screen's Retry: it is held again at the same tick
async function retried(page) {
  await page.hold('Escape', 40)
  await page.until(`${stage}?.dataset.screen === "paused"`, 10000)
  await sleep(150)
  const [x, y] = await page.evaluate(center('.paused .retry'))
  await page.press(x, y)
  await page.until(heldAgain, 120000)
  await sleep(250)
}

// A CPU profile across what a function does, its samples each on the page's clock: when it was taken, the time it
// stands for, and the stack of functions it stood in, innermost first
async function profiled(page, work, interval = 250) {
  await page.call('Profiler.enable')
  await page.call('Profiler.setSamplingInterval', { interval })
  await page.call('Profiler.start')
  const started = await page.evaluate('performance.now()')
  const done = await work()
  const { profile } = await page.call('Profiler.stop')
  await page.call('Profiler.disable')
  const offset = profile.startTime / 1000 - started
  const byId = new Map(profile.nodes.map((node) => [node.id, node]))
  const parent = new Map()
  for (const node of profile.nodes) for (const child of node.children ?? []) parent.set(child, node.id)
  const stacks = new Map()
  const stackOf = (id) => {
    if (stacks.has(id)) return stacks.get(id)
    const names = []
    for (let one = id; one !== undefined; one = parent.get(one)) {
      const frame = byId.get(one).callFrame
      names.push(`${frame.functionName || '(anonymous)'} ${frame.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '')}:${frame.lineNumber + 1}`)
    }
    stacks.set(id, names)
    return names
  }
  const samples = []
  let time = profile.startTime
  for (let place = 0; place < profile.samples.length; place++) {
    time += profile.timeDeltas[place]
    samples.push({ at: time / 1000 - offset, ms: (profile.timeDeltas[place + 1] ?? 0) / 1000, stack: stackOf(profile.samples[place]) })
  }
  return { done, samples }
}
// The samples that stood in the canvas kit's bake, and the time they stand for
const inBake = (samples) => samples.filter((one) => one.stack.some((name) => /^bake \/src\/core\/canvas\/bake\.ts:/.test(name)))
const sumOf = (samples) => samples.reduce((sum, one) => sum + one.ms, 0)

// A retry's frames, one for each time the browser drew: the page's own callback and three's fall in the same frame,
// so a time within half a frame of the last is the same frame
function framesDrawn(times) {
  const drawn = []
  for (const one of [...times].sort((a, b) => a - b)) if (drawn.length === 0 || one - drawn.at(-1) > 8) drawn.push(one)
  return drawn
}
// The longest wait between two builds of a pipeline or a program in a row, from a retry's press to the run moving,
// with the frames drawn through it. The renderer builds a few at a time and waits for one of them to be done
// before it asks for the next, so a build that takes long holds every later one back
function longestWait(take) {
  const builds = take.builds ?? []
  const drawn = framesDrawn((take.frames ?? []).map(([begun]) => begun))
  let wait = { link: 0, of: builds.length, ms: 0, frames: 0, apart: 0 }
  for (let place = 1; place < builds.length; place++) {
    const ms = builds[place] - builds[place - 1]
    if (ms <= wait.ms) continue
    const through = drawn.filter((one) => one > builds[place - 1] && one < builds[place])
    wait = { link: place + 1, of: builds.length, ms: round(ms, 1), frames: through.length, apart: through.length > 1 ? round((through.at(-1) - through[0]) / (through.length - 1), 1) : 0 }
  }
  return wait
}
// Whether a retry holds no bake, sends no array texture's layers and makes no tile
const untouched = (take) => take.bake.samples === 0 && take.arrays === 0 && take.textures.tilesMade.length === 0
// Whether a retry past the second waited on one build alone: clean, and its time over the second all in one wait
// between two builds in a row. The last release does the same now and then, at the same build and for as long
const stalled = (take) => untouched(take) && take.moving >= 1000 && take.moving - longestWait(take).ms < 1000
// A retry against the second: clean and inside it; or stalled, and then taken once again as it was first taken,
// that take clean and inside the second. Past the second for any other cause, or stalled twice, it fails
const inTime = (first, again) => (stalled(first) ? again !== null && untouched(again) && again.moving < 1000 : untouched(first) && first.moving < 1000)
// What a stretch of the page's time was spent on, from a profile: the functions that took most of it themselves,
// and those it was spent inside, of the page's own and of three's
function heldBy(samples, from, to, count = 8) {
  const own = new Map()
  const inside = new Map()
  for (const one of samples) {
    if (one.at < from || one.at > to) continue
    own.set(one.stack[0], (own.get(one.stack[0]) ?? 0) + one.ms)
    for (const name of new Set(one.stack)) inside.set(name, (inside.get(name) ?? 0) + one.ms)
  }
  const top = (map, keep) =>
    [...map.entries()]
      .filter(([name]) => keep(name))
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([name, ms]) => `${name.replace(/^(\S+) .*\/([^/]+:\d+)$/, '$1 $2')} ${round(ms, 1)}`)
  const ofNote = (name) => /\/src\/core\/(render|canvas)\//.test(name) || /^(build|buildAsync|generate|compileAsync|createRenderPipeline|createRenderPipelineAsync|linkProgram|getProgramParameter|bake) /.test(name)
  return { self: top(own, () => true), inside: top(inside, ofNote) }
}
// The textures the browser made and let go between two times, that a tile could be: in sRGB with a chain of mips
const tileLike = (record) => (record[5] === 'rgba8unorm-srgb' || record[5] === '35907') && record[4] > 1
const ofTexture = (record) => `${record[1]}x${record[2]}${record[3] > 1 ? `x${record[3]}` : ''}`
function textureChanges(records, from, to) {
  const made = records.filter((one) => one[0] >= from && one[0] <= to)
  const gone = records.filter((one) => one[6] >= from && one[6] <= to)
  return { made: made.map(ofTexture), gone: gone.map(ofTexture), tilesMade: made.filter(tileLike).map(ofTexture), tilesGone: gone.filter(tileLike).map(ofTexture) }
}
// The bytes of the textures a tile could be that are alive at a time, each with its chain of mips at four bytes a
// texel. The read-out's bytes hold the render targets and the shadow map beside them, which a change of the tier
// makes again at once, as it always has, so what the tiles hold is read here from the browser's own textures
function tileBytesAt(records, time) {
  let bytes = 0
  for (const one of records) {
    if (!tileLike(one) || one[0] > time || (one[6] >= 0 && one[6] <= time)) continue
    for (let mip = 0; mip < one[4]; mip++) bytes += Math.max(1, one[1] >> mip) * Math.max(1, one[2] >> mip) * one[3] * 4
  }
  return bytes
}
// The frames a load drew, as the page drew them: the rAF time, when its work began, and how long it took. Three's
// own animation loop asks for every frame too, with nothing to do in it, so where a load is forced only the
// callbacks that burnt it are the page's frames
async function framesOf(page, forced = 0) {
  const spans = await page.evaluate('Array.from(window.spans.subarray(0, 3 * window.spanCount))')
  const frames = []
  for (let place = 0; place < spans.length; place += 3) if (spans[place + 2] >= forced - 0.5) frames.push({ now: spans[place], begun: spans[place + 1], took: spans[place + 2] })
  return frames
}

try {
  // ───── The reading of a retry past the second, from retries the page recorded ─────

  // Storm at the phone tier on WebGL 2, throttled four times, retried forty times and twenty on this tree and forty
  // on the last release, each take saved with its builds and frames. Each row passes where the reading does what it
  // should: lets a clean take that waited on one build be taken again, and fails the rest. Where a recording is
  // missing, one row reports which, and nothing is read
  if (parts.has('retake')) {
    const files = ['probe-now-40', 'probe', 'probe-release-40'].map((name) => `values-stall-${name}.json`)
    const missing = files.filter((file) => !existsSync(`${shots}${file}`))
    if (missing.length > 0) row('the reading of a retry past the second, from retries recorded', 'recorded', `not read: checks/shots/keep/ holds no ${missing.join(', ')}`, null)
    else {
      const [forty, twenty, released] = files.map((file) => JSON.parse(readFileSync(`${shots}${file}`, 'utf8')).probe)
      const inside = forty.find((one) => one.moving < 1000)
      const once = forty.find((one) => one.moving >= 1000)
      const twice = twenty.find((one) => one.moving >= 1000)
      const baking = released.find((one) => one.moving >= 1000)
      const described = (one) => { const wait = longestWait(one); return `moving ${one.moving} ms, ${one.bake.samples} samples in bake, ${one.arrays} sends to an array texture, tiles made ${JSON.stringify(one.textures.tilesMade)}; its longest wait ${wait.ms} ms before build ${wait.link} of ${wait.of}, ${wait.frames} frames drawn through it some ${wait.apart} ms apart` }
      const cases = [
        ['a clean retry inside the second is in time', inside, null, true],
        ['a clean retry past the second on one wait, taken again inside it, is in time', once, inside, true],
        ['a retry past the second on one wait with a bake in it fails, on the last release', baking, inside, false],
        ['a retry that waits on one build at both takes fails', once, twice, false],
        ['a retry past the second by more than its one wait fails: the take above with 600 ms put after its wait', once && { ...once, moving: round(once.moving + 600, 1) }, inside, false],
      ]
      values.retake = []
      for (const [check, first, again, expected] of cases) {
        const read = first ? inTime(first, again) : null
        values.retake.push({ check, read, expected })
        row(`${check}`, 'recorded', first ? `first take: ${described(first)}${again ? `; taken again: ${described(again)}` : ''}; read ${read ? 'in time' : 'not in time'}` : 'no such take recorded', read === expected)
      }
    }
  }

  // ───── What decides whether a laid set is kept, with a fault planted for each row ─────

  if (parts.has('faults')) {
    const render = new URL('../src/core/render/', import.meta.url)
    const source = readFileSync(new URL('keep.ts', render), 'utf8')
    const test = readFileSync(new URL('keep.test.ts', render), 'utf8')
    const quality = readFileSync(new URL('quality.ts', render), 'utf8')
    const folder = `${shots}faults/`
    rmSync(folder, { recursive: true, force: true })
    // The test, run over a copy of the rule, by Node's own runner: the rows that pass and those that fail
    const tested = (rule, place) => {
      const dir = `${folder}${place}/`
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${dir}keep.ts`, rule)
      writeFileSync(`${dir}keep.test.ts`, test)
      writeFileSync(`${dir}quality.ts`, quality)
      let out = ''
      try {
        out = execFileSync(execPath, ['--experimental-strip-types', '--no-warnings', '--test', '--test-reporter=tap', `${dir}keep.test.ts`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
      } catch (error) {
        out = String(error.stdout ?? '')
      }
      return { passing: [...out.matchAll(/^ok \d+ - (.*)$/gm)].map((one) => one[1].trim()), failing: [...out.matchAll(/^not ok \d+ - (.*)$/gm)].map((one) => one[1].trim()) }
    }
    const clean = tested(source, 'as-written')
    values.faults = { clean }
    row('the table of what is kept and what is made again, keep.test.ts over the rule as written', 'node', `${clean.passing.length} rows pass and ${clean.failing.length} fail: ${clean.passing.map((name) => `"${name}"`).join('; ')}`, clean.failing.length === 0 && clean.passing.length === 11)
    const faults = [
      { row: 'kept: a new run in the same look, variant, motion setting, without and measure, at the tier the set was made at', name: "a level's start never keeps a set", from: 'return made.live === now.live && made.size === now.size && made.second === now.second', to: 'return false' },
      { row: 'kept: a change of the tier alone, with the run past its first tick', name: 'a run past its first tick is not set apart', from: '  if (run !== null && run.tick > 0) return true\n', to: '' },
      { row: "kept: a change of a setting that no tile's making reads", name: 'the making reads the debug setting', from: 'without: options.without,', to: "without: 'debug' in options && options.debug === true ? 'debug' : options.without," },
      { row: 'made again: a change of the look', name: 'the look is not compared', from: 'made.look !== now.look || ', to: '' },
      { row: 'made again: a change of the variant', name: 'the variant is not compared', from: ' || made.variant !== now.variant', to: '' },
      { row: 'made again: a change of the motion setting', name: 'the motion setting is not compared', from: 'made.reduceMotion !== now.reduceMotion || ', to: '' },
      { row: 'made again: a change of without', name: 'without is not compared', from: ' || made.without !== now.without', to: '' },
      { row: 'made again: a change of measure', name: 'measure is not compared', from: ' || made.measure !== now.measure', to: '' },
      { row: 'made again: a run at its first tick, at a tier whose tiles are not those the set was made at', name: 'a run at its first tick is taken for one past it', from: 'run.tick > 0', to: 'run.tick >= 0' },
      { row: 'made again: no run, at a tier whose tiles are not those the set was made at', name: 'no run is taken for a run past its first tick', from: 'run !== null && run.tick > 0', to: 'run === null || run.tick > 0' },
      { row: 'made: where no set is laid yet', name: 'no set is taken to serve', from: 'if (made === null) return false', to: 'if (made === null) return true' },
    ]
    values.faults.planted = []
    for (const [place, fault] of faults.entries()) {
      const found = source.split(fault.from).length - 1
      if (found !== 1) {
        row(`with a fault planted, ${fault.name}`, 'node', `the fault could not be planted: the rule's text holds what it changes ${found} times, not once`, false)
        continue
      }
      const result = tested(source.replace(fault.from, fault.to), `fault-${place}`)
      values.faults.planted.push({ ...fault, ...result })
      row(`with a fault planted, ${fault.name}: the row "${fault.row}" fails`, 'node', `rows that fail: ${result.failing.map((name) => `"${name}"`).join('; ') || 'none'}`, result.failing.includes(fault.row) && clean.passing.includes(fault.row))
    }
  }

  // ───── The cost of warming each variant's live tiles, which picks the variant the mid and full tiers are read in ─────

  if (parts.has('warm') || (!costliest && (parts.has('tiers') || parts.has('cost')))) {
    const page = tabs[0]
    await page.goto(`${base}?fixture&level=fixture`, `${stage}?.dataset.screen`)
    const warmed = await page.evaluate(`(async () => {
      const look = (await import('/src/core/render/looks/proof.ts')).default
      const { paletteOf } = await import('/src/core/render/looks/plain.ts')
      const { drawTile } = await import('/src/core/canvas/tile.ts')
      await (await import('/src/core/canvas/stamp.ts')).loadStars()
      const out = {}
      for (const variant of look.variants) {
        const times = {}
        for (const size of [1024, 512]) {
          for (const [name, slot] of ${JSON.stringify(tileNames)}) {
            const canvas = new OffscreenCanvas(size, size)
            const context = canvas.getContext('2d')
            const tile = drawTile(variant.tiles[name], context, size, paletteOf(look, variant.id), { slot })
            const begun = performance.now()
            tile.to(0)
            context.getImageData(0, 0, 1, 1)
            times[name + size] = performance.now() - begun
          }
        }
        out[variant.id] = times
      }
      return out
    })()`)
    values.warm = warmed
    const costs = Object.entries(warmed).map(([variant, times]) => [variant, times.sky1024 + times.floor1024])
    costs.sort((a, b) => b[1] - a[1])
    costliest ??= costs[0][0]
    row("the warming of each variant's two live tiles, a whole loop of steps each, on the GPU's canvas as a live tile is drawn", 'canvas', Object.entries(warmed).map(([variant, times]) => `${variant}: at 1,024 the sky ${round(times.sky1024, 1)} and the floor ${round(times.floor1024, 1)} ms, at 512 ${round(times.sky512, 1)} and ${round(times.floor512, 1)} ms`).join('; ') + `; so the variant read at the mid and full tiers is ${costliest}`, null)
  }
  values.costliest = costliest

  // ───── A retry: the run lost on purpose, then Retry on its result ─────

  // From the press to play and to the run moving, the long tasks after the press, the canvases and the pictures'
  // bytes sent to the GPU between the press and the run moving, the textures made and let go, and the time spent in
  // the bake by a CPU profile across it
  async function retry(page, query, rate = 1) {
    await page.throttle(1)
    await page.goto(address(`pilot=worst&${query}`), `${stage}?.dataset.result`, 180000)
    await page.until('document.querySelector(".result .retry")', 30000)
    await sleep(400)
    const [x, y] = await page.evaluate(center('.result .retry'))
    const before = await page.evaluate('({ uploads: { ...window.kept.uploads }, now: performance.now() })')
    await page.throttle(rate)
    const { samples } = await profiled(page, async () => {
      await page.press(x, y)
      await page.until(moved, 20000)
    })
    await page.throttle(1)
    const record = await page.evaluate('window.kept')
    const pressed = record.presses.findLast((one) => one >= before.now) ?? before.now
    const playing = record.changes.find(([when, name, value]) => when >= pressed && name === 'data-screen' && value === 'playing')?.[0]
    const moving = record.changes.find(([when, name, value]) => when >= pressed && name === 'mark' && value !== '0%')?.[0]
    const long = record.long.filter(([start]) => start >= pressed - 5).map(([start, took]) => [round(start - pressed, 1), round(took, 1)])
    const baked = inBake(samples.filter((one) => one.at >= pressed - 5 && one.at <= moving))
    const read = await page.attributes()
    return {
      playing: round(playing - pressed, 1),
      moving: round(moving - pressed, 1),
      long,
      canvases: record.uploads.canvas - before.uploads.canvas,
      data: record.uploads.data - before.uploads.data,
      arrays: record.uploads.array - before.uploads.array,
      textures: textureChanges(record.textures, pressed, moving),
      bake: { samples: baked.length, ms: round(sumOf(baked), 1) },
      builds: record.builds.filter((one) => one >= pressed && one <= moving).map((one) => round(one - pressed, 1)),
      frames: (await framesOf(page)).filter((one) => one.begun >= pressed && one.begun <= moving).map((one) => [round(one.begun - pressed, 1), round(one.took, 1)]),
      tier: read.tier,
      backend: read.backend,
    }
  }

  if (parts.has('retry')) {
    values.retry = []
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4]) {
        const found = {}
        for (const variant of variants) {
          const first = await retry(tabs[0], `tier=phone&variant=${variant}${flag}`, rate)
          // A retry that waited on one build alone is taken once again, as it was first taken
          const again = stalled(first) ? await retry(tabs[0], `tier=phone&variant=${variant}${flag}`, rate) : null
          found[variant] = { ...first, again }
        }
        values.retry.push({ backend, rate, found })
        const taken = (one) => `play ${one.playing} ms after the press, moving ${one.moving} ms; long tasks ${JSON.stringify(one.long)}; ${one.bake.samples} samples in bake (${one.bake.ms} ms); ${one.data} sends of a picture's bytes, ${one.arrays} of them to an array texture; tiles made ${JSON.stringify(one.textures.tilesMade)}, let go ${JSON.stringify(one.textures.tilesGone)}; read back ${one.tier}, ${one.backend}`
        const waited = (one) => { const wait = longestWait(one); return `past the second on one wait of ${wait.ms} ms before build ${wait.link} of ${wait.of}, ${wait.frames} frames drawn through it some ${wait.apart} ms apart` }
        row(
          `a retry at the phone tier, CPU ${rate === 1 ? 'plain' : 'throttled 4 times'}: from the press to the run moving, with no bake in it`,
          backend,
          Object.entries(found)
            .map(([variant, one]) => (one.again ? `${variant}: ${taken(one)}, ${waited(one)}; taken again: ${taken(one.again)}` : `${variant}: ${taken(one)}`))
            .join('; '),
          Object.values(found).every((one) => inTime(one, one.again) && [one, one.again ?? one].every((take) => take.tier === 'phone' && take.backend === backend)),
        )
      }
    }
  }

  if (parts.has('tiers')) {
    values.tiers = []
    for (const [backend, flag] of backends) {
      for (const tier of ['mid', 'full']) {
        const loads = []
        for (let load = 0; load < 2; load++) loads.push(await retry(tabs[0], `tier=${tier}&variant=${costliest}${flag}`))
        // The steps each kept tile takes to the new run's first tick, from the tick it was last drawn for, the
        // lost run's last, by the kit's own arithmetic; a tile made anew takes a whole loop of them to warm
        const steps = tileNames.map(([name, slot]) => `${name} ${stepsTo(tileTick(worst.ticks, 256, slot), tileTick(0, 256, slot), 256)}`)
        values.tiers.push({ backend, tier, loads, steps, lastTick: worst.ticks })
        row(
          `a retry at the ${tier} tier in ${costliest}: from the press to the run moving, twice`,
          backend,
          `${loads.map((one) => `play ${one.playing} ms, moving ${one.moving} ms, long tasks ${JSON.stringify(one.long)}, tiles made ${JSON.stringify(one.textures.tilesMade)}`).join('; and ')}; two loads differ by ${round(Math.abs(loads[0].moving - loads[1].moving), 1)} ms; a kept tile's steps to the run's first tick from the lost run's last, ${worst.ticks}: ${steps.join(', ')}, where a tile made anew takes ${256 / 2}`,
          null,
        )
      }
    }
  }

  // ───── A kept tile draws what a fresh one draws ─────

  if (parts.has('same')) {
    values.same = []
    const tick = 480
    const jobs = []
    for (const [backend, flag] of backends) {
      for (const tier of ['full', 'phone']) {
        for (const variant of variants) {
          const url = address(`pilot&at=${at(tick)}&tier=${tier}&variant=${variant}${flag}`)
          const name = `same-${backend}-${tier}-${variant}`
          jobs.push(async (page) => ({ backend, tier, variant, kind: 'a', ...(await hold(page, url, `${name}-a`)) }))
          jobs.push(async (page) => ({ backend, tier, variant, kind: 'b', ...(await hold(page, url, `${name}-b`)) }))
          jobs.push(async (page) => {
            await page.goto(url, settled, 120000)
            await retried(page)
            await page.evaluate(canvasAlone)
            await sleep(250)
            const read = await page.attributes()
            return { backend, tier, variant, kind: 'retry', read, picture: await steady(page, `${shots}${name}-retry.png`), trouble: page.log.filter(loud) }
          })
        }
      }
    }
    const found = await spread(jobs)
    for (const [backend] of backends) {
      for (const tier of ['full', 'phone']) {
        for (const variant of variants) {
          const of = (kind) => found.find((one) => one.backend === backend && one.tier === tier && one.variant === variant && one.kind === kind)
          const [a, b, again] = [of('a'), of('b'), of('retry')]
          const floor = await chrome.compare(a.picture, b.picture)
          const across = await chrome.compare(a.picture, again.picture)
          values.same.push({ backend, tier, variant, floor, across, ticks: [a.read.tick, again.read.tick], draws: [a.read.draws, again.read.draws] })
          const readBack = [a, b, again].every((one) => one.read.tier === tier && one.read.backend === backend && one.read.tick === tick)
          row(`${variant} at the ${tier} tier, tick ${tick} held in a run begun by Retry against a fresh load`, backend, `floor ${told(floor)}; across ${told(across)}; data-draws ${JSON.stringify(a.read.draws)} and ${JSON.stringify(again.read.draws)}; read back ${readBack}; ${[a, b, again].reduce((sum, one) => sum + one.trouble.length, 0)} lines of trouble`, readBack && same(floor, across))
        }
      }
    }
  }

  // ───── The step down in play ─────

  // Under a forced load with no tier named, the governor steps down to mid and then to phone in play: the frame
  // that takes each step, its work less the burn, what it was spent on by a CPU profile across the load, the time
  // in the bake, and the textures the renderer holds just before each step and just after
  async function stepped(page, query) {
    await page.goto(address(`pilot&load=${burn}&at=20&${query}`), `${stage}?.dataset.screen === "playing"`, 60000)
    // The renderer is there once the Canvas has made it, a little after play begins
    for (let tries = 0; tries < 100 && !(await page.evaluate('window.track()')); tries++) await sleep(50)
    const { samples } = await profiled(page, () => page.until(settled, 120000), 500)
    const record = await page.evaluate('window.kept')
    const frames = await framesOf(page, burn)
    const tiers = record.changes.filter(([, name]) => name === 'data-tier')
    const steps = []
    let from = tiers[0]?.[2]
    for (const [when, , tier] of tiers) {
      if (tier === from) continue
      from = tier
      // The take is in the first frame begun once the store holds the new tier
      const frame = frames.find((one) => one.begun >= when)
      if (!frame) continue
      const end = frame.begun + frame.took
      const before = record.memory.findLast(([time]) => time < frame.begun)
      const after = record.memory.find(([time]) => time > end + 100)
      steps.push({
        tier,
        at: round(when / 1000, 2),
        took: round(frame.took - burn, 1),
        bytes: [before?.[3], after?.[3]],
        textures: [before?.[2], after?.[2]],
        changes: textureChanges(record.textures, frame.begun, end + 50),
        tiles: [tileBytesAt(record.textures, frame.begun), tileBytesAt(record.textures, end + 50)],
        held: heldBy(samples, frame.begun, end),
      })
    }
    const playing = record.changes.find(([, name, value]) => name === 'data-screen' && value === 'playing')?.[0] ?? 0
    const longest = frames.filter((one) => one.begun > playing + 1500).reduce((most, one) => (one.took > most.took ? one : most), { took: 0, begun: 0 })
    const read = await page.attributes()
    return { steps, longest: { took: round(longest.took - burn, 1), at: round(longest.begun / 1000, 2) }, bake: round(sumOf(inBake(samples)), 1), bakeSamples: inBake(samples).length, tier: read.tier, trouble: page.log.filter(loud) }
  }

  if (parts.has('step')) {
    values.step = []
    for (const [backend, flag] of backends) {
      for (const alone of ['', 'tiles.sky', 'tiles.floor']) {
        const loads = []
        for (let load = 0; load < 2; load++) loads.push(await stepped(tabs[0], `${alone ? `without=${alone}` : ''}${flag}`))
        values.step.push({ backend, alone, loads })
        for (const tier of ['mid', 'phone']) {
          const taken = loads.map((one) => one.steps.find((step) => step.tier === tier))
          const told2 = taken.map((one, place) => (one ? `${one.took} ms at ${one.at} s, the textures' bytes ${mib(one.bytes[0])} MiB before and ${mib(one.bytes[1])} MiB after, the tiles' ${mib(one.tiles[0])} MiB before and ${mib(one.tiles[1])} MiB after, tiles made ${JSON.stringify(one.changes.tilesMade)} and let go ${JSON.stringify(one.changes.tilesGone)}; the run's longest ${loads[place].longest.took} ms at ${loads[place].longest.at} s` : 'no step'))
          row(`?load=${burn} and no ?tier=${alone ? `, ${alone} left out` : ''}: the frame that takes the step to ${tier}, its work less the burn, two loads`, backend, `${told2.join('; and ')}; samples in bake across each load ${loads.map((one) => one.bakeSamples).join(' and ')}`, null)
        }
        const step = loads[0].steps.find((one) => one.tier === 'phone')
        if (step) row(`?load=${burn} and no ?tier=${alone ? `, ${alone} left out` : ''}: what the frame that steps to phone holds, by the profile`, backend, `in itself: ${step.held.self.join('; ')}; inside: ${step.held.inside.join('; ')}`, null)
      }
    }
  }

  // ───── After the step down, a Retry; and a tier chosen in the settings at a pause ─────

  if (parts.has('level')) {
    values.level = []
    for (const [backend, flag] of backends) {
      // The run steps down in play and is held at 15 s, at the phone tier; Retry begins the next run at that tier
      const page = tabs[0]
      await page.goto(address(`pilot&load=${burn}&at=15${flag}`), settled, 120000)
      const held = await page.attributes()
      await page.hold('Escape', 40)
      await page.until(`${stage}?.dataset.screen === "paused"`, 10000)
      await sleep(200)
      const [x, y] = await page.evaluate(center('.paused .retry'))
      const before = await page.evaluate('performance.now()')
      const { samples } = await profiled(page, async () => {
        await page.press(x, y)
        await page.until(moved, 20000)
      })
      await page.until(heldAgain, 120000)
      await sleep(250)
      const after = await page.attributes()
      const record = await page.evaluate('window.kept')
      const pressed = record.presses.findLast((one) => one >= before) ?? before
      const moving = record.changes.find(([when, name, value]) => when >= pressed && name === 'mark' && value !== '0%')?.[0]
      const baked = inBake(samples.filter((one) => one.at >= pressed - 5))
      const fresh = await hold(tabs[1], address(`pilot&load=${burn}&at=15&tier=phone${flag}`), null)
      const pick = (read) => ({ tier: read.tier, textures: read.textures, bytes: read.textureBytes, geometries: read.geometries, plain: read.plain })
      const entry = { backend, held: pick(held), after: pick(after), fresh: pick(fresh.read), moving: round(moving - pressed, 1), bake: round(sumOf(baked), 1), bakeEnds: baked.length ? round(baked.at(-1).at - pressed, 1) : null, long: record.long.filter(([start]) => start >= pressed - 5).map(([start, took]) => [round(start - pressed, 1), round(took, 1)]), changes: textureChanges(record.textures, pressed, moving) }
      values.level.push(entry)
      row(
        'after the step down in play, a Retry: the next run takes the phone tier\'s tiles before its first tick',
        backend,
        `held before: ${held.tier}, ${held.textures} textures, ${mib(held.textureBytes)} MiB; after the Retry ${after.tier}, ${after.textures}, ${mib(after.textureBytes)} MiB and ${after.geometries} geometries; a fresh load with ?tier=phone ${fresh.read.tier}, ${fresh.read.textures}, ${mib(fresh.read.textureBytes)} MiB and ${fresh.read.geometries}; the bake ${entry.bake} ms of samples, its last ${entry.bakeEnds} ms after the press, and the run moving ${entry.moving} ms after it; long tasks ${JSON.stringify(entry.long)}; tiles made ${JSON.stringify(entry.changes.tilesMade)}`,
        held.tier === 'phone' && after.tier === 'phone' && after.textureBytes === fresh.read.textureBytes && after.textures === fresh.read.textures && after.geometries === fresh.read.geometries && entry.bakeEnds !== null && entry.bakeEnds < entry.moving,
      )

      // A tier chosen in the settings at a pause: the read-out's tier changes at once, the tiles not until the next
      // run. The rest of the tier, its shadow map among it, changes at once as it always has, so the tiles are read
      // by their own bytes
      for (const chosen of ['mid', 'phone']) {
        await page.goto(address(`pilot&at=8${flag}`), settled, 120000)
        const first = await page.attributes()
        await page.hold('Escape', 40)
        await page.until(`${stage}?.dataset.screen === "paused"`, 10000)
        await sleep(300)
        const memoryBefore = await page.evaluate('window.memory()')
        const marked = await page.evaluate('performance.now()')
        await page.evaluate(`(() => { const one = document.querySelector('.paused select[name="quality"]'); one.value = ${JSON.stringify(chosen)}; one.dispatchEvent(new Event('change', { bubbles: true })) })()`)
        await page.until(`${stage}?.dataset.tier === ${JSON.stringify(chosen)}`, 5000)
        const tierAt = await page.evaluate('performance.now()')
        await sleep(600)
        const memoryPaused = await page.evaluate('window.memory()')
        const record2 = await page.evaluate('window.kept')
        const atPause = textureChanges(record2.textures, marked, tierAt + 600)
        const tiles = [tileBytesAt(record2.textures, marked), tileBytesAt(record2.textures, tierAt + 600)]
        const [rx, ry] = await page.evaluate(center('.paused .retry'))
        await page.press(rx, ry)
        await page.until(heldAgain, 120000)
        await sleep(250)
        const next = await page.attributes()
        await page.evaluate('localStorage.clear()')
        const pinned = await hold(tabs[1], address(`pilot&at=8&tier=${chosen}${flag}`), null)
        await tabs[1].evaluate('localStorage.clear()')
        const choice = { chosen, first: pick(first), memoryBefore, memoryPaused, atPause, tiles, next: pick(next), pinned: pick(pinned.read), tierAfter: round(tierAt - marked, 1) }
        values.level.push({ backend, choice })
        row(
          `${chosen} chosen in the settings at a pause: data-tier at once, the tiles not until the next run`,
          backend,
          `data-tier ${first.tier}, then ${chosen} ${choice.tierAfter} ms after the choice; at the pause the renderer's textures ${memoryBefore?.textures} and ${mib(memoryBefore?.bytes)} MiB before the choice and ${memoryPaused?.textures} and ${mib(memoryPaused?.bytes)} MiB after it, the tiles' ${mib(tiles[0])} MiB before and ${mib(tiles[1])} MiB after, tiles made ${JSON.stringify(atPause.tilesMade)} and let go ${JSON.stringify(atPause.tilesGone)}, all textures made ${JSON.stringify(atPause.made)} and let go ${JSON.stringify(atPause.gone)}; the next run held ${next.tier}, ${next.textures} textures, ${mib(next.textureBytes)} MiB; a load with ?tier=${chosen} ${pinned.read.tier}, ${pinned.read.textures}, ${mib(pinned.read.textureBytes)} MiB`,
          first.tier === 'full' && next.tier === chosen && atPause.tilesMade.length === 0 && atPause.tilesGone.length === 0 && next.textureBytes === pinned.read.textureBytes && next.textures === pinned.read.textures && tiles[0] > 0 && tiles[1] === tiles[0],
        )
      }
    }
  }

  // ───── What kept tiles cost a run that stepped down ─────

  if (parts.has('cost')) {
    values.cost = []
    // The frames' work less the burn over a stretch of seconds from when the run first moved
    const stretch = (frames, from, to) => {
      const took = frames.filter((one) => one.begun >= from && one.begun < to).map((one) => one.took - burn)
      return { mean: round(mean(took), 3), frames: took.length }
    }
    const runOf = async (page, query) => {
      await page.goto(address(`pilot&load=${burn}&at=20&variant=${costliest}&${query}`), settled, 120000)
      const record = await page.evaluate('window.kept')
      const frames = await framesOf(page, burn)
      const moving = record.changes.find(([, name, value]) => name === 'mark' && value !== '0%')?.[0] ?? 0
      const tiers = []
      for (const [when, name, value] of record.changes) if (name === 'data-tier' && value !== tiers.at(-1)?.[1]) tiers.push([when, value])
      return { frames, moving, tiers }
    }
    for (const [backend, flag] of backends) {
      for (let load = 0; load < 2; load++) {
        const steppedRun = await runOf(tabs[0], flag.slice(1))
        const toMid = steppedRun.tiers.find(([, tier]) => tier === 'mid')?.[0]
        const toPhone = steppedRun.tiers.find(([, tier]) => tier === 'phone')?.[0]
        if (!toMid || !toPhone) {
          row(`what kept tiles cost a run that stepped down, in ${costliest}`, backend, `the run did not step down to both tiers: ${JSON.stringify(steppedRun.tiers)}`, null)
          continue
        }
        // From a second after each step to a fifth of a second before the next, or six seconds on
        const midStretch = [toMid - steppedRun.moving + 1000, toPhone - steppedRun.moving - 200]
        const phoneStretch = [toPhone - steppedRun.moving + 1000, toPhone - steppedRun.moving + 7000]
        const mid = await runOf(tabs[0], `tier=mid${flag}`)
        const phone = await runOf(tabs[0], `tier=phone${flag}`)
        const read = (run, [from, to]) => stretch(run.frames, run.moving + from, run.moving + to)
        const entry = { backend, load, stretches: { mid: midStretch, phone: phoneStretch }, stepped: { mid: read(steppedRun, midStretch), phone: read(steppedRun, phoneStretch) }, pinned: { mid: read(mid, midStretch), phone: read(phone, phoneStretch) } }
        values.cost.push(entry)
        row(
          `what kept tiles cost a run that stepped down, in ${costliest}, load ${load + 1}: the frame's mean less the burn over the same seconds of the run`,
          backend,
          `at mid, reached by a step with the full tier's tiles kept, ${entry.stepped.mid.mean} ms over ${entry.stepped.mid.frames} frames, against ${entry.pinned.mid.mean} ms over ${entry.pinned.mid.frames} with ?tier=mid, from ${round(midStretch[0] / 1000, 2)} to ${round(midStretch[1] / 1000, 2)} s after the run moved; at phone ${entry.stepped.phone.mean} ms over ${entry.stepped.phone.frames} against ${entry.pinned.phone.mean} ms over ${entry.pinned.phone.frames} with ?tier=phone, from ${round(phoneStretch[0] / 1000, 2)} to ${round(phoneStretch[1] / 1000, 2)} s`,
          null,
        )
      }
    }
  }

  // ───── Nothing leaks across twenty retries ─────

  if (parts.has('leak')) {
    values.leak = []
    for (const [backend, flag] of backends) {
      for (const variant of ['night', 'storm']) {
        const page = tabs[0]
        await page.goto(address(`pilot&at=1&tier=phone&variant=${variant}${flag}`), settled, 120000)
        const heap = async () => {
          await page.call('HeapProfiler.enable')
          await page.call('HeapProfiler.collectGarbage')
          await sleep(2500)
          return page.evaluate('performance.memory.usedJSHeapSize')
        }
        const first = await page.attributes()
        const heapFirst = await heap()
        for (let made = 0; made < 20; made++) await retried(page)
        const last = await page.attributes()
        const heapLast = await heap()
        const pick = (read) => [read.textures, read.textureBytes, read.geometries]
        values.leak.push({ backend, variant, first: pick(first), last: pick(last), heap: [heapFirst, heapLast], trouble: page.log.filter(loud) })
        row(
          `${variant}: twenty retries at the phone tier, what the renderer holds and the heap`,
          backend,
          `data-textures, data-texture-bytes and data-geometries ${JSON.stringify(pick(first))} before and ${JSON.stringify(pick(last))} after; usedJSHeapSize 2.5 s after a collection ${round(heapFirst / 1e6, 2)} MB before and ${round(heapLast / 1e6, 2)} MB after; ${page.log.filter(loud).length} lines of trouble`,
          pick(first).join() === pick(last).join() && last.tier === 'phone' && page.log.filter(loud).length === 0,
        )
      }
    }
  }

  // ───── A lost device ─────

  if (parts.has('lose')) {
    values.lose = []
    const found = await spread(
      ['phone', 'full'].map((tier) => async (page) => {
        await page.goto(address(`pilot&lose=20&tier=${tier}`), `${stage}?.dataset.result`, 180000)
        return { tier, read: await page.attributes(), changes: await page.evaluate('window.kept.changes'), trouble: page.log.filter(loud) }
      }),
    )
    for (const one of found) {
      const backendAfter = one.changes.filter(([, name]) => name === 'data-backend').at(-1)?.[2]
      values.lose.push({ tier: one.tier, lost: one.read.lostTick, resumed: one.read.resumedTick, result: one.read.result, backendAfter, tierAfter: one.read.tier })
      row(`a pilot's run with ?lose=20 at the ${one.tier} tier`, 'webgpu, then webgl', `data-lost-tick ${one.read.lostTick}, data-resumed-tick ${one.read.resumedTick}; data-result ${JSON.stringify(one.read.result)} against the rules' count ${piloted.count}, ${piloted.ticks} ticks; data-backend ${backendAfter} after, data-tier ${one.read.tier}`, one.read.lostTick === one.read.resumedTick && one.read.result.count === piloted.count && one.read.result.ticks === piloted.ticks && backendAfter === 'webgl' && one.read.tier === one.tier)
    }
  }

  // ───── The measures, on a fresh load and after a Retry ─────

  if (parts.has('measure')) {
    values.measure = []
    const jobs = []
    for (const variant of variants) {
      for (const tier of ['full', 'phone']) {
        for (const [backend, flag] of backends) {
          jobs.push(async (page) => {
            await page.goto(address(`pilot&at=3&measure&tier=${tier}&variant=${variant}${flag}`), settled, 120000)
            const fresh = await page.attributes()
            await retried(page)
            const again = await page.attributes()
            return { variant, tier, backend, fresh, again, trouble: page.log.filter(loud) }
          })
        }
      }
    }
    const within = (read) => read.seam >= 0 && read.seam <= 1 && read.loop === 0
    for (const one of await spread(jobs)) {
      values.measure.push({ variant: one.variant, tier: one.tier, backend: one.backend, fresh: [one.fresh.seam, one.fresh.loop], again: [one.again.seam, one.again.loop], plain: one.again.plain })
      const readBack = [one.fresh, one.again].every((read) => read.tier === one.tier && read.backend === one.backend && read.variant === one.variant)
      row(`${one.variant}: data-seam and data-loop with ?measure, ${one.tier === 'full' ? 'live at the full tier' : 'baked at the phone tier'}, on a fresh load and after a Retry`, one.backend, `fresh ${round(one.fresh.seam, 4)} and ${one.fresh.loop}; after a Retry ${round(one.again.seam, 4)} and ${one.again.loop}; tiles drawn plain ${JSON.stringify(one.again.plain.filter((name) => name.startsWith('tiles.')))}; read back ${readBack}; ${one.trouble.length} lines of trouble`, readBack && within(one.fresh) && within(one.again) && one.trouble.length === 0)
    }
  }

  // ───── The heap's bytes a tick ─────

  if (parts.has('heap')) {
    values.heap = []
    for (const [backend, flag] of backends) {
      // A tab of its own, since a second load in one tab shows nothing of what a first one boxes
      const page = await tab()
      await page.goto(address(`pilot${flag}`), `${stage}?.dataset.screen === "playing"`, 60000)
      await page.until(`window.kept.changes.some(([, name, value]) => name === "mark" && value !== "0%")`, 30000)
      await sleep(1000)
      const samples = await page.heap(30)
      await page.close()
      const ticks = 30 * 60
      const under = samples.filter((one) => one.url.startsWith('/src/'))
      const render = under.filter((one) => one.url.startsWith('/src/core/render/'))
      const rules = under.filter((one) => one.url.startsWith('/src/core/rules/'))
      const rest = under.filter((one) => !one.url.startsWith('/src/core/render/') && !one.url.startsWith('/src/core/rules/'))
      const bytes = (list) => list.reduce((sum, one) => sum + one.size, 0)
      const byFunction = new Map()
      for (const one of under) {
        const key = `${one.name} ${one.url.replace(/^\/src\//, '')}:${one.line}`
        byFunction.set(key, (byFunction.get(key) ?? 0) + one.size)
      }
      const top = [...byFunction.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
      values.heap.push({ backend, ticks, render: bytes(render), rules: bytes(rules), rest: bytes(rest), top })
      row(`the heap's bytes a tick over thirty seconds of a pilot's run, begun a second after it moved`, backend, `the rules ${round(bytes(rules) / ticks, 1)}, the render files ${round(bytes(render) / ticks, 1)}, the rest under src ${round(bytes(rest) / ticks, 1)}; most by function: ${top.map(([name, size]) => `${name} ${round(size / ticks, 1)}`).join('; ')}`, null)
    }
  }

  // ───── The pictures against the last release ─────

  if (parts.has('release') && release) {
    values.release = []
    const subjects = []
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        for (const variant of variants) for (const tick of [180, 480, 924]) subjects.push({ backend, tier, name: `proof ${variant}`, tick, query: (on) => address(`pilot&at=${at(tick)}&tier=${tier}&variant=${variant}${flag}`, on), file: `release-${backend}-${tier}-${variant}-${tick}` })
        for (const tick of [600, 2310, 3223]) subjects.push({ backend, tier, name: 'Greenwood', tick, query: (on) => `${on}?level=greenwood&pilot&seed=1&at=${at(tick)}&tier=${tier}${flag}`, file: `release-${backend}-${tier}-greenwood-${tick}` })
      }
    }
    // A floor for each look, tier and backend: two loads of one held moment from the last release
    const floors = {}
    const floorJobs = []
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        floorJobs.push(async (page) => ({ key: `proof-${backend}-${tier}`, one: await hold(page, address(`pilot&at=${at(480)}&tier=${tier}${flag}`, release), '') }))
        floorJobs.push(async (page) => ({ key: `proof-${backend}-${tier}`, one: await hold(page, address(`pilot&at=${at(480)}&tier=${tier}${flag}`, release), '') }))
        floorJobs.push(async (page) => ({ key: `Greenwood-${backend}-${tier}`, one: await hold(page, `${release}?level=greenwood&pilot&seed=1&at=${at(2310)}&tier=${tier}${flag}`, '') }))
        floorJobs.push(async (page) => ({ key: `Greenwood-${backend}-${tier}`, one: await hold(page, `${release}?level=greenwood&pilot&seed=1&at=${at(2310)}&tier=${tier}${flag}`, '') }))
      }
    }
    const floorLoads = await spread(floorJobs)
    for (const key of new Set(floorLoads.map((one) => one.key))) {
      const [a, b] = floorLoads.filter((one) => one.key === key)
      floors[key] = await chrome.compare(a.one.picture, b.one.picture)
    }
    const found = await spread(subjects.flatMap((subject) => [async (page) => ({ subject, side: 'release', ...(await hold(page, subject.query(release), `${subject.file}-release`, 180000)) }), async (page) => ({ subject, side: 'now', ...(await hold(page, subject.query(base), `${subject.file}-now`, 180000)) })]))
    for (const subject of subjects) {
      const [then, now] = ['release', 'now'].map((side) => found.find((one) => one.subject === subject && one.side === side))
      const floor = floors[`${subject.name.startsWith('proof') ? 'proof' : 'Greenwood'}-${subject.backend}-${subject.tier}`]
      const across = await chrome.compare(then.picture, now.picture)
      values.release.push({ name: subject.name, backend: subject.backend, tier: subject.tier, tick: subject.tick, floor, across, draws: [then.read.draws, now.read.draws] })
      const readBack = [then, now].every((one) => one.read.tier === subject.tier && one.read.backend === subject.backend && one.read.tick === subject.tick)
      row(`${subject.name} at the ${subject.tier} tier, tick ${subject.tick}: against the last release`, subject.backend, `floor ${told(floor)}; across ${told(across)}; data-draws ${JSON.stringify(then.read.draws)} and ${JSON.stringify(now.read.draws)}; read back ${readBack}`, readBack && same(floor, across) && JSON.stringify(then.read.draws) === JSON.stringify(now.read.draws))
    }
    const greenwood = await spread(backends.map(([backend, flag]) => async (page) => {
      await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, `${stage}?.dataset.result`, 180000)
      return { backend, read: await page.attributes() }
    }))
    for (const one of greenwood) row("the pilot's run of Greenwood with seed 1", one.backend, `data-result ${JSON.stringify(one.read.result)}`, one.read.result.count === 1630)
    values.greenwood = greenwood.map((one) => ({ backend: one.backend, result: one.read.result }))
  }
} finally {
  if (chrome) await chrome.close()
}

const suffix = `-${label}${given.length > 0 ? `-${given.join('-')}` : ''}`
writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
exit(failed ? 1 : 0)
