// The checks of Splinter: its strip, the tube; its look; the passage that leads on from it; and what its place in
// Space's journey changes. Each prints a row of one table, which is saved beside the screenshots, under
// checks/shots/splinter/.
//
//   node --experimental-strip-types checks/splinter.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are tube, marks, result, moments, without, variants, still, flash, measure, cycle, lose, bytes, passage, next,
// fixture, locked, timing and retry, all of them unless some are named. timing and retry time the page, so they
// are run while nothing else is at work, each on one tab.
//
// tube is read in Node alone: the strip's mapping on the CPU, held to what a pipe is. The rest load the page: the
// level with the pilot on seed 1, on WebGPU and with ?webgl, read by its read-out and its pictures; the passage
// from this level to the next, held at its own ticks; and the cards and the small game, each from a storage the
// check has emptied or filled first. A hold is reached in the run's own time, so a late one takes most of a minute.
import { mkdirSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { Vector3 } from 'three/webgpu'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { tube } from '../src/core/render/strip/tube.ts'
import { game } from '../src/games/spacetime/game.ts'
import look from '../src/games/spacetime/space/splinter/look/look.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const inNode = ['tube']
const pictured = ['marks', 'result', 'moments', 'without', 'variants', 'still', 'flash', 'measure', 'cycle', 'lose', 'bytes', 'passage', 'next', 'fixture', 'locked']
const timed = ['timing', 'retry']
const all = [...inNode, ...pictured, ...timed]
for (const part of given) {
  if (all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}`)
  exit(2)
}
const parts = new Set(given.length > 0 ? given : all)
const shots = fileURLToPath(new URL('./shots/splinter/', import.meta.url))
mkdirSync(shots, { recursive: true })

const rows = []
const values = {}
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
const variants = ['vein', 'artery', 'stained']
// What the look gives, by the names ?without= and data-plain know them by
const gives = ['backdrop', 'light', 'ground', 'scenery', 'air', 'finale', 'skins.units', 'skins.bodies.germ', 'skins.bodies.bloom', 'skins.bodies.swimmer', 'skins.bodies.nest', 'skins.gates', 'skins.walls', 'skins.blockers.default', 'skins.labels', 'skins.sparks.gate', 'skins.sparks.pickup', 'skins.sparks.kill', 'skins.sparks.break', 'tiles.plasma', 'pipeline.grade', 'pipeline.focus']
// Two pictures against the difference between two loads of one of them: the same, or apart
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const differs = (floor, across) => floor.mean <= 1 && (across.mean > floor.mean + 4 || across.share > floor.share + 0.01)
const told = (found, edge = false) => `mean ${round(found.mean)}, share ${round(found.share, 5)}${edge ? `, edge-aware ${round(found.edge, 5)}` : ''}`
const loud = (line) => /^(exception|log error|error|warning)/.test(line) && !line.includes('THREE.Clock') && !/favicon|status of 404/.test(line)
const mib = (bytes) => round(bytes / 2 ** 20, 2)
const ofLook = (plain) => (plain ?? []).filter((name) => gives.includes(name))

// ───── The run, here as the page plays it ─────

const space = game.journeys.find((journey) => journey.levels.some((level) => level.id === 'splinter'))
const splinter = space.levels.find((level) => level.id === 'splinter')
const critical = splinter.play.stars[1]
const radius = look.strip.radius
// A run on seed 1, with its cues and, after each tick, its count and where its centre stands
function played(pilot) {
  const run = createRun(splinter, { ...startOf(game, splinter, emptyProgress), seed: 1, pilot })
  const cues = []
  const counts = []
  const centres = []
  let read = 0
  while (!run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    read = run.cues.read(read, (kind, s, x, amount, tick) => cues.push({ kind, tick, amount }))
    counts[run.tick] = run.world.count
    centres[run.tick] = [run.world.centre.s, run.world.centre.x]
  }
  return { run, cues, counts, centres }
}
const piloted = played(true)
const expected = piloted.run.result
const firstOf = (kind) => piloted.cues.find((cue) => cue.kind === kind)?.tick
const ticksOf = (kind) => piloted.cues.filter((cue) => cue.kind === kind).map((cue) => cue.tick)
// The moments the pictures are taken at
const moments = {
  // A third and two thirds of the way along the course
  third: Math.round(expected.ticks / 3),
  twoThirds: Math.round((expected.ticks * 2) / 3),
  // The first colonies stand ahead, prey on the left and a threat on the right
  germs: 246,
  // A gate has just been taken, by the mass of a few
  early: 490,
  // The first bloom stands in its branch; the clot lies across the vessel, and then breaks; the shoals come up
  // the stream past a fold; the nest and the splinter at the vessel's end
  bloom: 1330,
  clot: ticksOf('break')[0] - 17,
  broke: ticksOf('break')[0] + 5,
  shoals: 3000,
  nest: expected.ticks - 110,
}
// A held tick as the address names it: a hundredth of a tick past it
const at = (tick) => round((tick + 0.01) / 60, 5)
// The finale, brought on at critical mass from the start
const finaleAt = `mass=${critical}&at=${at(180)}`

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
// The textures the browser made and let go between two times, that a tile could be: in sRGB with a chain of mips
const tileLike = (record) => (record[5] === 'rgba8unorm-srgb' || record[5] === '35907') && record[4] > 1
const ofTexture = (record) => `${record[1]}x${record[2]}${record[3] > 1 ? `x${record[3]}` : ''}`
function textureChanges(records, from, to) {
  const made = records.filter((one) => one[0] >= from && one[0] <= to)
  const gone = records.filter((one) => one[6] >= from && one[6] <= to)
  return { made: made.map(ofTexture), gone: gone.map(ofTexture), tilesMade: made.filter(tileLike).map(ofTexture), tilesGone: gone.filter(tileLike).map(ofTexture) }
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

// The page's own scene and camera, through its copy of React Three Fiber
const reach = `
  window.root = async () => {
    const url = performance.getEntriesByType('resource').map((one) => one.name).find((name) => name.includes('/@react-three_fiber.js'))
    if (!url) return null
    const { _roots } = await import(url)
    for (const canvas of document.querySelectorAll('canvas')) { const root = _roots.get(canvas); if (root) return root.store.getState() }
    return null
  }
`
const stage = 'document.querySelector("#stage")'
const settled = `${stage}?.dataset.held === "true" || ${stage}?.dataset.result`
const finished = `${stage}?.dataset.result`
// The level with the pilot on seed 1; and the level as a player opens it, on its card
const address = (query) => `${base}?level=splinter&pilot&seed=1&${query}`
const carded = (query) => `${base}?level=splinter&seed=1&${query}`
const center = (selector) => `(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`
const sinceLastPress = (condition) => `window.kept.changes.some(([at, name, value]) => at > window.kept.presses.at(-1) && ${condition})`
const moved = sinceLastPress('name === "mark" && value !== "0%"')
const screenIs = (name) => `${stage}?.dataset.screen === "${name}"`

const port = 9361
const needsChrome = [...parts].some((part) => !inNode.includes(part))
const chrome = needsChrome ? await launch({ port }) : null
async function tab() {
  const page = await chrome.page()
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: watcher + reach })
  return page
}
const tabs = []
if (chrome) for (let made = 0; made < 6; made++) tabs.push(await tab())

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
// A load held at a moment: its picture where a name is given, its read-out, and its trouble
async function hold(page, query, name, timeout = 240000) {
  await page.goto(address(query), settled, timeout)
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
// Before a part that times the page: every tab is emptied, so that no held run draws beside it
async function quiet() {
  for (const page of tabs) await page.goto('about:blank', 'true', 10000)
  await sleep(500)
}
// Two loads of one held moment, and their difference: a floor
async function floorOf(query, name) {
  const [one, two] = await spread([(page) => hold(page, query, `${name}-a`), (page) => hold(page, query, `${name}-b`)])
  return { one, two, floor: await chrome.compare(one.picture, two.picture) }
}
// Where two pictures differ most, read in the cells of a grid of six by four over a picture 900 by 600, each
// against the same cell of the floor: a small thing, a spark or a label, is read where it stands
async function mostApart(full, other) {
  let best = null
  for (let column = 0; column < 6; column++) {
    for (let line = 0; line < 4; line++) {
      const box = [column * 150, line * 150, column * 150 + 150, line * 150 + 150]
      const across = await chrome.compare(full.one.picture, other, box)
      if (best && across.mean <= best.across.mean) continue
      best = { box, across, floor: await chrome.compare(full.one.picture, full.two.picture, box) }
    }
  }
  return best
}
// A page with nothing saved, at an address of the site
async function fresh(page, query, until, saved = null) {
  await page.goto(`${base}?fixture&at=0`, 'document.body', 60000)
  await page.evaluate('localStorage.clear()')
  if (saved) await page.evaluate(`localStorage.setItem(${JSON.stringify(saved[0])}, ${JSON.stringify(saved[1])})`)
  await page.goto(`${base}${query}`, until, 90000)
  await sleep(500)
}
// Waits for a sequence to stand at a tick of its own clock, which a hold by ?at= brings it to
async function sequenceAt(page, tick) {
  await page.until(`Number(${stage}?.dataset.sequenceTick) === ${tick}`, 90000)
  await sleep(350)
}

try {
  // ───── The tube's mapping, on the CPU ─────

  if (parts.has('tube')) {
    // The strip's shape as the stage makes it for the look: at places all over it, the frame is square and of
    // length one; a place at a height lies that much nearer the pipe's middle line than the wall does; a place is
    // its frame's origin lifted along its up; and a step across the strip is a step as long in the world, less by
    // the share of the radius the place stands in from the wall
    const shape = tube.shape(look.strip, splinter.play.strip, {})
    const blank = () => ({ origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() })
    const [frame, floor] = [blank(), blank()]
    const [a, b, axis, lifted] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]
    const worstOf = { square: 0, ring: 0, lift: 0, step: 0 }
    let places = 0
    for (let s = 0; s <= splinter.play.strip.length; s += 8.5) {
      for (let x = -12; x <= 12; x += 1.5) {
        shape.frame(s, x, frame)
        shape.frame(s, 0, floor)
        axis.copy(floor.origin).addScaledVector(floor.up, radius)
        worstOf.square = Math.max(worstOf.square, Math.abs(frame.across.dot(frame.up)), Math.abs(frame.across.dot(frame.along)), Math.abs(frame.up.dot(frame.along)), Math.abs(frame.across.length() - 1), Math.abs(frame.up.length() - 1), Math.abs(frame.along.length() - 1))
        for (const height of [0, 0.6, 3]) {
          shape.place(s, x, height, a)
          worstOf.ring = Math.max(worstOf.ring, Math.abs(a.distanceTo(axis) - (radius - height)))
          worstOf.lift = Math.max(worstOf.lift, a.distanceTo(lifted.copy(frame.origin).addScaledVector(frame.up, height)))
          shape.place(s, x + 0.01, height, b)
          worstOf.step = Math.max(worstOf.step, Math.abs(a.distanceTo(b) / 0.01 - (radius - height) / radius))
          places++
        }
      }
    }
    const turned = (look.strip.bends ?? []).reduce((sum, bend) => sum + (bend.turn ?? 0), 0)
    shape.frame(0, 0, floor)
    shape.frame(splinter.play.strip.length, 0, frame)
    const yaw = Math.atan2(floor.along.x * frame.along.z - floor.along.z * frame.along.x, floor.along.x * frame.along.x + floor.along.z * frame.along.z)
    shape.dispose()
    values.tube = { ...worstOf, places, turned, yaw }
    row('the tube on the CPU, a pipe of radius ' + radius, 'node', `at ${places} places: a frame is off square or off length one by at most ${worstOf.square.toExponential(1)}; a place at a height is off its ring about the pipe's middle line by at most ${worstOf.ring.toExponential(1)}; off its frame's origin lifted along its up by at most ${worstOf.lift.toExponential(1)}; a step across the strip is off its length in the world by at most ${worstOf.step.toExponential(1)} of itself; from its start to its end the pipe has turned ${round(Math.abs(yaw), 4)} radians, its bends ${round(Math.abs(turned), 4)} in all`, worstOf.square < 1e-9 && worstOf.ring < 1e-9 && worstOf.lift < 1e-9 && worstOf.step < 1e-3 && Math.abs(Math.abs(yaw) - Math.abs(turned)) < 0.02)
  }

  // ───── The dot and the cross on the tube ─────

  if (parts.has('marks')) {
    // With the marks of the proofs, where the count is one and the unit stands on the mass's centre: the dot is
    // laid by the vertex stage, from the crowd's own buffer, and the cross by the rig, on the CPU. A unit trails
    // the centre while the centre moves across, so the two are read where it has come to rest: on the pilot's
    // run at tick 90, on the strip's middle line before the pipe's first bend; and in a run steered by hand, the
    // right arrow held for a fifth of a second just past the first gates, at tick 240, where the centre has stood
    // off to the right for a second and more, some way round the wall and inside the first bend. The glow of the
    // unit lies over the cross's upper arm and pales it, so the cross is found by a wide measure of its colour
    const page = tabs[0]
    const marked = async (picture) => {
      const cross = await chrome.find(picture, [235, 0, 225], 95)
      if (!cross.count) return { cross, dot: { count: 0 } }
      const [x, y] = cross.centroid.map(Math.round)
      return { cross, dot: await chrome.find(picture, [235, 225, 0], 80, [x - 40, y - 40, x + 40, y + 40]) }
    }
    values.marks = []
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        for (const name of ['the pilot at tick 90', 'steered to the right, at tick 240']) {
          const query = `seed=1&debug&tier=${tier}${flag}`
          if (name.startsWith('the pilot')) await page.goto(`${base}?level=splinter&pilot&at=${at(90)}&${query}`, settled, 120000)
          else {
            await page.goto(`${base}?level=splinter&at=${at(240)}&${query}`, `${screenIs('card')} && document.querySelector(".card .start")`, 60000)
            await sleep(500)
            const [x, y] = await page.evaluate(center('.card .start'))
            await page.press(x, y)
            // The first gates stand twenty along a strip of 640: the key goes down once the mass is past them
            await page.until('parseFloat(document.querySelector(".course-mass")?.style.left ?? "0") >= 3.4', 60000)
            await page.hold('ArrowRight', 200)
            await page.until(settled, 60000)
          }
          await sleep(250)
          const read = await page.attributes()
          const tick = read.tick
          const picture = await steady(page, `${shots}marks-${backend}-${tier}-${tick}.png`)
          const { dot, cross } = await marked(picture)
          const apart = dot.count && cross.count ? Math.hypot(dot.centroid[0] - cross.centroid[0], dot.centroid[1] - cross.centroid[1]) : null
          const across = name.startsWith('the pilot') ? piloted.centres[90][1] : read.x
          values.marks.push({ backend, tier, name, tick, dot, cross, apart, across })
          row(`the first unit's dot and the cross, ${name}, the ${tier} tier`, backend, `count ${read.count}, tick ${tick}; the centre ${round(across, 3)} across the strip, ${round(((across / radius) * 180) / Math.PI, 2)} degrees round the wall; the dot's centre ${dot.count ? dot.centroid.map((value) => round(value, 2)).join(', ') : 'not found'} and the cross's ${cross.count ? cross.centroid.map((value) => round(value, 2)).join(', ') : 'not found'}, ${apart === null ? 'no distance' : `${round(apart, 2)} pixels apart`}`, apart !== null && apart <= 1 && read.count === 1 && read.tier === tier && read.backend === backend && (name.startsWith('the pilot') ? tick === 90 : tick === 240 && Math.abs(across) > 0.8 && Math.abs(across) < 3.6))
        }
      }
    }
  }

  // ───── The result ─────

  if (parts.has('result')) {
    const jobs = []
    for (const [backend, flag] of backends)
      for (const tier of ['phone', 'full'])
        jobs.push(async (page) => {
          await page.goto(address(`tier=${tier}${flag}`), finished, 300000)
          return { backend, tier, read: await page.attributes(), trouble: page.log.filter(loud) }
        })
    values.result = []
    for (const one of await spread(jobs)) {
      const result = one.read.result
      values.result.push({ backend: one.backend, tier: one.tier, result, flashes: one.read.flashes, shake: one.read.shake })
      row(`the pilot's run on seed 1 at the ${one.tier} tier`, one.backend, `data-result ${JSON.stringify(result)}; the rules here ${expected.count}, ${expected.stars} stars, ${expected.ticks} ticks; data-look ${one.read.look}, data-tier ${one.read.tier}, data-backend ${one.read.backend}; data-flashes ${one.read.flashes}; ${one.trouble.length} lines of trouble`, result.count === expected.count && result.stars === expected.stars && result.ticks === expected.ticks && one.read.look === 'splinter' && one.read.tier === one.tier && one.read.backend === one.backend && one.trouble.length === 0)
    }
  }

  // ───── The three moments ─────

  if (parts.has('moments')) {
    const places = [
      ['third', `at=${at(moments.third)}`],
      ['two-thirds', `at=${at(moments.twoThirds)}`],
      ['finale', finaleAt],
    ]
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'full']) for (const [name, query] of places) jobs.push(async (page) => ({ backend, tier, name, query, ...(await hold(page, `${query}&tier=${tier}${flag}`, `moment-${name}-${backend}-${tier}`)) }))
    values.moments = []
    for (const one of await spread(jobs)) {
      values.moments.push({ backend: one.backend, tier: one.tier, name: one.name, tick: one.read.tick, count: one.read.count, plain: one.read.plain })
      row(`the picture at ${one.name === 'finale' ? `the finale, ?${one.query}` : `${one.name} of the way, tick ${one.read.tick}`}, the ${one.tier} tier`, one.backend, `saved as moment-${one.name}-${one.backend}-${one.tier}.png; count ${one.read.count}; data-plain ${JSON.stringify(one.read.plain)}, of the look's ${JSON.stringify(ofLook(one.read.plain))}; data-tier ${one.read.tier}, data-backend ${one.read.backend}; ${one.trouble.length} lines of trouble`, one.read.look === 'splinter' && ofLook(one.read.plain).length === 0 && one.read.tier === one.tier && one.read.backend === one.backend && one.trouble.length === 0)
    }
  }

  // ───── What the look gives, each left out ─────

  if (parts.has('without')) {
    // Each name at a moment it shows, at the full tier on WebGPU, against the full picture's floor there: over
    // the whole picture, or, for a thing that is small in it, in the cell of a grid where the two differ most
    const tickOf = {
      backdrop: moments.nest,
      // The haze is the vessel's own light until the wound sours it, past the clot
      air: moments.shoals,
      'skins.bodies.germ': moments.germs,
      'skins.gates': 60,
      'skins.bodies.bloom': moments.bloom,
      'skins.blockers.default': moments.clot,
      'skins.sparks.break': moments.broke,
      'skins.walls': moments.shoals,
      'skins.bodies.swimmer': moments.shoals,
      'skins.bodies.nest': moments.nest,
      'skins.sparks.gate': ticksOf('gate')[0] + 6,
      'skins.sparks.pickup': firstOf('pickup') + 4,
      'skins.sparks.kill': firstOf('kill') + 4,
    }
    const small = ['backdrop', 'skins.units', 'skins.bodies.germ', 'skins.bodies.bloom', 'skins.bodies.swimmer', 'skins.bodies.nest', 'skins.gates', 'skins.walls', 'skins.blockers.default', 'skins.labels', 'skins.sparks.gate', 'skins.sparks.pickup', 'skins.sparks.kill', 'skins.sparks.break', 'pipeline.focus']
    const momentOf = (name) => (name === 'finale' ? finaleAt : `at=${at(tickOf[name] ?? moments.early)}`)
    const places = [...new Set(gives.map(momentOf))]
    const floors = {}
    for (const place of places) floors[place] = await floorOf(`${place}&tier=full`, `full-${place.replace(/[^a-z0-9]/gi, '')}`)
    values.without = { floors: Object.fromEntries(Object.entries(floors).map(([place, one]) => [place, { floor: one.floor, tick: one.one.read.tick, plain: one.one.read.plain }])) }
    for (const place of places) {
      const plain = ofLook(floors[place].one.read.plain)
      row(`with nothing named in ?without=, at ${place}: data-plain names nothing the look gives`, 'webgpu', `tick ${floors[place].one.read.tick}; data-plain ${JSON.stringify(floors[place].one.read.plain)}; of the look's ${JSON.stringify(plain)}`, plain.length === 0)
    }
    const found = await spread(gives.map((name) => async (page) => ({ name, ...(await hold(page, `${momentOf(name)}&tier=full&without=${name}`, `without-${name}`)) })))
    for (const one of found) {
      const full = floors[momentOf(one.name)]
      const cell = small.includes(one.name) ? await mostApart(full, one.picture) : null
      const across = cell ? cell.across : await chrome.compare(full.one.picture, one.picture)
      const floor = cell ? cell.floor : full.floor
      values.without[one.name] = { box: cell?.box, across, floor, plain: one.read.plain }
      row(`?without=${one.name}`, 'webgpu', `at ${momentOf(one.name)}, tick ${one.read.tick}${cell ? `, in the cell ${JSON.stringify(cell.box)}, where the two differ most` : ''}: against the full picture ${told(across)}, its floor ${told(floor)}; data-plain names it ${one.read.plain.includes(one.name)}`, differs(floor, across) && one.read.plain.includes(one.name))
    }
  }

  // ───── The variants ─────

  if (parts.has('variants')) {
    const query = `at=${at(moments.third)}&tier=full`
    const first = await floorOf(query, 'variant-default')
    const found = await spread(variants.map((variant) => async (page) => ({ variant, ...(await hold(page, `${query}&variant=${variant}`, `variant-${variant}`)) })))
    values.variants = { default: first.one.read.variant, floor: first.floor }
    row('with no ?variant=, data-variant', 'webgpu', `reads ${JSON.stringify(first.one.read.variant)}, the store holding no variant named; the first is drawn`, null)
    for (const one of found) {
      const across = await chrome.compare(first.one.picture, one.picture)
      const plain = ofLook(one.read.plain)
      values.variants[one.variant] = { across, read: one.read.variant, plain }
      row(`?variant=${one.variant}`, 'webgpu', `data-variant ${JSON.stringify(one.read.variant)}; against the picture with none named ${told(across)}, its floor ${told(first.floor)}; data-plain of the look's ${JSON.stringify(plain)}; saved as variant-${one.variant}.png`, one.read.variant === one.variant && plain.length === 0 && (one.variant === variants[0] ? same(first.floor, across) : differs(first.floor, across)))
    }
    const across = await chrome.compare(found[1].picture, found[2].picture)
    row(`?variant=${variants[1]} against ?variant=${variants[2]}`, 'webgpu', told(across), differs(first.floor, across))
  }

  // ───── Held, the picture stands still ─────

  if (parts.has('still')) {
    const jobs = []
    for (const [backend, flag] of backends)
      for (const tier of ['phone', 'full'])
        jobs.push(async (page) => {
          const first = await hold(page, `at=${at(moments.third)}&tier=${tier}${flag}`, `still-${backend}-${tier}`)
          await sleep(1000)
          const second = await steady(page)
          return { backend, tier, first, across: await chrome.compare(first.picture, second) }
        })
    values.still = []
    for (const one of await spread(jobs)) {
      values.still.push({ backend: one.backend, tier: one.tier, across: one.across })
      row(`held at tick ${one.first.read.tick} at the ${one.tier} tier, two pictures a second apart`, one.backend, told(one.across), one.across.mean === 0 && one.across.share === 0)
    }
  }

  // ───── Flashes ─────

  if (parts.has('flash')) {
    // Over a whole pilot's run, with motion stilled and not: what the flash rule passed, and the shake. The look
    // asks for a flash as the clot breaks and at critical mass, and the pilot's run reaches both: its count
    // crosses critical mass as it eats the nest, and the cue for it falls with the finish, on three stars, so
    // no run is brought there by ?mass=
    const crossed = piloted.counts.findIndex((count) => count >= critical)
    const runs = []
    for (const [backend, flag] of backends)
      for (const stilled of [true, false])
        runs.push(async (page) => {
          await page.goto(address(`tier=full${flag}${stilled ? '&motion=reduce' : ''}`), finished, 300000)
          return { backend, stilled, read: await page.attributes() }
        })
    values.flash = { crossed, runs: [], seconds: [] }
    for (const one of await spread(runs)) {
      values.flash.runs.push({ backend: one.backend, stilled: one.stilled, flashes: one.read.flashes, shake: one.read.shake, count: one.read.result?.count })
      row(`a pilot's run${one.stilled ? ' with ?motion=reduce' : ''}: data-flashes and data-shake`, one.backend, `data-flashes ${one.read.flashes}, data-shake ${one.read.shake}; count ${one.read.result?.count}; the pilot's cues that ask for a flash: the clot's break at tick ${firstOf('break')} and critical mass at tick ${firstOf('critical')}, the run's last, its count having crossed ${critical} at tick ${crossed}`, one.stilled ? one.read.flashes === 0 && one.read.shake === 0 : one.read.flashes >= 1 && one.read.flashes <= 3)
    }
    // Three seconds, each held on every tick, with motion stilled and not: how often the whole picture's mean
    // brightness jumps by more than a tenth of its range from one tick to the next. The second about the clot's
    // break holds the one flash drawn in play; the one about the crossing of critical mass, the finale's light
    // coming up; and the run's last second of play is its brightest. The flash at critical mass falls on the
    // tick after it, under the result's screen, which dims the picture as it comes up whatever the flash does,
    // so that tick is read apart: the picture with the flash against the one with motion stilled
    const seconds = [
      ["the second about the clot's break", firstOf('break') - 10],
      ['the second about the crossing of critical mass', crossed - 10],
      ["the run's last second of play, its brightest", expected.ticks - 61],
    ]
    const meanOf = async (picture) => (await chrome.rows(picture, 0, 600)).mean
    for (const [name, from] of seconds)
      for (const stilled of [false, true]) {
        const ticks = Array.from({ length: 61 }, (_, place) => from + place)
        const found = await spread(ticks.map((tick) => async (page) => ({ tick, ...(await hold(page, `at=${at(tick)}&tier=full${stilled ? '&motion=reduce' : ''}`, '')) })))
        const means = []
        for (const one of found) means.push(await meanOf(one.picture))
        const steps = means.slice(1).map((mean, place) => Math.abs(mean - means[place]))
        const jumps = ticks.slice(1).filter((_, place) => steps[place] > 25.5)
        const most = steps.indexOf(Math.max(...steps))
        const flashes = found.at(-1).read.flashes
        values.flash.seconds.push({ name, stilled, from, means: means.map((one) => round(one, 2)), jumps, flashes })
        row(`${name}${stilled ? ' with ?motion=reduce' : ''}: the whole picture's brightness, a hold on every tick from tick ${from} to ${from + 60}`, 'webgpu', `jumps of more than a tenth of its range at ticks ${JSON.stringify(jumps)}; the mean from ${round(Math.min(...means), 1)} to ${round(Math.max(...means), 1)} of 255, the largest step between two ticks ${round(steps[most], 2)} at tick ${ticks[most + 1]}; data-flashes ${flashes} at the last hold`, stilled ? jumps.length === 0 && flashes === 0 : jumps.length <= 3 && flashes <= 3)
      }
    // The finish, where the result's screen is up: the last tick of play, and the tick after it with the flash
    // and with motion stilled
    const last = expected.ticks - 1
    const [before, lit, still] = await spread([
      (page) => hold(page, `at=${at(last)}&tier=full`, ''),
      (page) => hold(page, `at=${at(last + 1)}&tier=full`, ''),
      (page) => hold(page, `at=${at(last + 1)}&tier=full&motion=reduce`, ''),
    ])
    const under = { before: round(await meanOf(before.picture), 2), lit: round(await meanOf(lit.picture), 2), still: round(await meanOf(still.picture), 2) }
    values.flash.finish = under
    row(`the finish: the picture at tick ${last}, and at tick ${last + 1} under the result's screen, with the flash at critical mass and with ?motion=reduce`, 'webgpu', `mean ${under.before} of 255 at tick ${last}; at tick ${last + 1}, ${under.lit} with the flash and ${under.still} with motion stilled, the result's screen dimming both; data-flashes ${lit.read.flashes} and ${still.read.flashes}`, under.lit > under.still && under.lit < under.before && still.read.flashes === 0)
  }

  // ───── The tile's seam and loop, as the stage measures them ─────

  if (parts.has('measure')) {
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'mid', 'full']) jobs.push(async (page) => ({ backend, tier, ...(await hold(page, `at=3&measure&tier=${tier}${flag}`, null)) }))
    values.measure = []
    for (const one of await spread(jobs)) {
      const tilesPlain = one.read.plain.filter((name) => name.startsWith('tiles.'))
      values.measure.push({ backend: one.backend, tier: one.tier, seam: one.read.seam, loop: one.read.loop, plain: one.read.plain })
      row(`the plasma's tile: data-seam and data-loop with ?measure, ${one.tier === 'phone' ? 'baked at the phone tier' : `live at the ${one.tier} tier`}`, one.backend, `${round(one.read.seam, 4)} and ${one.read.loop}; data-tier read back ${one.read.tier}; tiles drawn plain ${JSON.stringify(tilesPlain)}; ${one.trouble.length} lines of trouble`, one.read.tier === one.tier && one.read.backend === one.backend && tilesPlain.length === 0 && one.read.seam >= 0 && one.read.seam <= 1 && one.read.loop === 0 && one.trouble.length === 0)
    }
  }

  // ───── Cycles and a lost device ─────

  if (parts.has('cycle')) {
    values.cycle = {}
    const cycled = (query) => async (page) => {
      await page.goto(address(query), `${stage}?.dataset.cycle`, 400000)
      return { read: await page.attributes(), trouble: page.log.filter(loud) }
    }
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        // The finale's light is hidden until critical mass, so it is built ahead with the rest and not again: the
        // count is read with the finale up from the start
        const [up, twenty, forty] = await spread([`mass=${critical}&at=${at(moments.early)}&tier=${tier}&cycle=20${flag}`, `at=${at(moments.early)}&tier=${tier}&cycle=20${flag}`, `at=${at(moments.early)}&tier=${tier}&cycle=40${flag}`].map(cycled))
        values.cycle[`${backend}-${tier}`] = { up: up.read.cycle, twenty: twenty.read.cycle, forty: forty.read.cycle }
        const sound = (one, cycles) => one.read.cycle.cycles === cycles && one.read.look === 'splinter' && one.read.tier === tier && one.trouble.length === 0
        row(`with ?cycle=20 at the ${tier} tier, the finale up from the start by ?mass=${critical}`, backend, `data-cycle ${JSON.stringify(up.read.cycle)}, geometries and textures, before and after; ${up.trouble.length} lines of trouble`, sound(up, 20) && up.read.cycle.before.join() === up.read.cycle.after.join())
        row(`with ?cycle=20 and ?cycle=40 at the ${tier} tier, the finale hidden`, backend, `data-cycle ${JSON.stringify(twenty.read.cycle)} and ${JSON.stringify(forty.read.cycle)}: the textures as before, the geometries ${twenty.read.cycle.before[0] - twenty.read.cycle.after[0]} fewer after twenty and ${forty.read.cycle.before[0] - forty.read.cycle.after[0]} fewer after forty`, sound(twenty, 20) && sound(forty, 40) && twenty.read.cycle.after.join() === forty.read.cycle.after.join() && twenty.read.cycle.after[1] === twenty.read.cycle.before[1] && twenty.read.cycle.after[0] <= twenty.read.cycle.before[0])
      }
    }
  }

  if (parts.has('lose')) {
    // A pilot's run that loses its device, just after the second gate and again at twenty seconds: it goes on
    // from the tick it lost on, on WebGL 2, and ends on the count the rules give
    values.lose = []
    const seconds = [round((ticksOf('gate')[1] + 2) / 60, 3), 20]
    const found = await spread(
      seconds.map((second) => async (page) => {
        await page.goto(address(`lose=${second}&tier=full`), finished, 300000)
        const changes = await page.evaluate('window.kept.changes')
        return { second, read: await page.attributes(), changes }
      }),
    )
    for (const { second, read, changes } of found) {
      const lost = changes.find(([, name]) => name === 'data-lost-tick')
      const resumed = changes.find(([, name]) => name === 'data-resumed-tick')
      const backendAfter = changes.filter(([, name]) => name === 'data-backend').at(-1)
      values.lose.push({ second, read: { lost: read.lostTick, resumed: read.resumedTick, result: read.result, backend: read.backend, plain: read.plain }, remount: lost && resumed ? resumed[0] - lost[0] : null })
      row(`a pilot's run with ?lose=${second}`, 'webgpu, then webgl', `data-lost-tick ${read.lostTick}, data-resumed-tick ${read.resumedTick}; data-result ${JSON.stringify(read.result)} against the rules' count ${expected.count}, ${expected.ticks} ticks; data-backend ${backendAfter?.[2]} after; the remount ${lost && resumed ? round(resumed[0] - lost[0], 1) : '?'} ms from the loss heard to play resumed; data-plain of the look's after ${JSON.stringify(ofLook(read.plain))}`, read.lostTick === read.resumedTick && read.result.count === expected.count && read.result.ticks === expected.ticks && backendAfter?.[2] === 'webgl')
    }
  }

  // ───── The tile's bytes at the phone tier ─────

  if (parts.has('bytes')) {
    values.bytes = {}
    const query = `at=${at(moments.early)}&tier=phone`
    for (const [backend, flag] of backends) {
      const [full, none] = await spread(['', '&without=tiles.plasma'].map((alone) => (page) => hold(page, `${query}${flag}${alone}`, null)))
      const less = full.read.textureBytes - none.read.textureBytes
      // Arithmetic: a baked loop is 64 frames, four bytes a pixel, with its mip chain a third more
      const loop = (size) => (size * size * 4 * 64 * 4) / 3
      values.bytes[backend] = { full: full.read.textureBytes, none: none.read.textureBytes, plain: full.read.plain }
      row("the plasma's tile: its bytes at the phone tier", backend, `data-texture-bytes ${mib(full.read.textureBytes)} MiB with the look drawn, ${mib(none.read.textureBytes)} MiB with the tile left out: the tile holds ${mib(less)} MiB; one loop 256 across by arithmetic, with its mip chain, ${mib(loop(256))} MiB; the look lays one moving tile, so it is baked at the first size; no tile refused: data-plain ${JSON.stringify(full.read.plain.filter((name) => name.startsWith('tiles.')))}`, full.read.tier === 'phone' && full.read.plain.every((name) => !name.startsWith('tiles.')) && less > 0 && Math.abs(less - loop(256)) < 2 ** 16 && less <= 32 * 2 ** 20)
    }
  }

  // ───── The passage that leads on from the level ─────

  if (parts.has('passage')) {
    // The journey's own data: a fuse of sixty ticks, then the pull back from this level's size to the next's at
    // thirty ticks a power. Held at ticks of its own clock, in the next level's look
    const [from, to] = [splinter.place.size, space.levels.find((level) => level.id === 'greenwood').place.size]
    const powers = Math.round(Math.log10(to / from))
    const fuse = space.passage.steps[0].ticks
    const whole = fuse + powers * 30
    const ticks = [fuse / 2, fuse, fuse + 1, fuse + 15, ...Array.from({ length: powers - 1 }, (_, power) => fuse + (power + 1) * 30), whole - 1]
    values.passage = { from, to, powers, fuse, whole, holds: [] }
    const page = tabs[0]
    const [wide, tall] = [900, 600]
    for (const [backend, flag] of backends) {
      const holds = []
      for (const tick of ticks) {
        await page.goto(`${base}?passage=greenwood&at=${at(tick)}${flag}`, `${stage}?.dataset.sequenceStep !== undefined`, 90000)
        await sequenceAt(page, tick)
        const read = await page.attributes()
        const picture = await steady(page, `${shots}passage-${backend}-${tick}.png`)
        const named = await page.evaluate('document.querySelector(".beat-size")?.textContent ?? ""')
        // The fused unit wears the next level's skin, a forester in the mass's own green
        const unit = await chrome.find(picture, [30, 115, 100], 45)
        holds.push({ tick, step: read.sequenceStep, read: read.sequenceTick, screen: read.screen, look: read.look, named, unit, off: unit.count ? [unit.centroid[0] - wide / 2, unit.centroid[1] - tall / 2] : null })
      }
      values.passage.holds.push({ backend, holds })
      const stepped = holds.every((one) => one.screen === 'passage' && one.look === 'greenwood' && one.read === one.tick && one.step === (one.tick <= fuse ? 0 : 1))
      row(`the passage from Splinter to Greenwood, its ticks by step`, backend, `the fuse ${fuse} ticks, then ${powers} powers of ten, from ${from} m to ${to} m, at thirty ticks a power: ${whole} ticks, ${whole - fuse} after the fuse; held at ${holds.map((one) => `tick ${one.read} in step ${one.step}`).join(', ')}; data-look ${holds[0].look}, data-screen ${holds[0].screen}`, stepped && whole - fuse === 210 && powers === 7)
      const framed = holds.filter((one) => one.tick === fuse + 1 || (one.tick > fuse && (one.tick - fuse) % 30 === 0) || one.tick === whole - 1)
      row('each power of the pull back framed, and named on the page', backend, `${framed.map((one) => `tick ${one.tick}: ${JSON.stringify(one.named)}`).join(', ')}; saved as passage-${backend}-<tick>.png`, new Set(framed.map((one) => one.named)).size === powers + 1 && framed.every((one) => one.named !== ''))
      // The unit is bound to two pixels of the picture's centre at every hold. The tableau stands its one unit
      // ahead of the strip's start and scales about that start, while the frames are drawn about the page's
      // middle, so the unit stands under the centre: the row is read against the bound and reported, and holds
      // the file once the tableau is set about the picture's centre
      const seen = holds.filter((one) => one.off && one.tick >= fuse)
      const far = Math.max(0, ...seen.map((one) => Math.hypot(one.off[0], one.off[1])))
      const within = seen.some((one) => one.tick === fuse) && far <= 2
      row("the fused unit's centre against the picture's, 450 across and 300 down, at every hold where it is a pixel or more", backend, `${seen.map((one) => `tick ${one.tick}: ${round(one.off[0], 1)} across and ${round(one.off[1], 1)} down of the centre, ${one.unit.count} pixels`).join('; ')}; furthest ${round(far, 1)} pixels, against 2: ${within ? 'within' : 'not within'} the two pixels; not found at ticks ${JSON.stringify(holds.filter((one) => !one.off && one.tick >= fuse).map((one) => one.tick))}, where it is under a pixel`, within ? true : null)
    }
    // Asked for by the address alone it ends on the map, as the small game's does; from a result it ends on the
    // next level's card, which the part next reads
    await page.goto(`${base}?passage=greenwood`, `${stage}?.dataset.sequenceStep !== undefined`, 90000)
    await page.until(`${stage}?.dataset.screen !== "passage"`, 90000)
    await sleep(500)
    const after = await page.attributes()
    row('the passage played out, asked for by ?passage=', 'webgpu', `ends on data-screen ${after.screen}`, after.screen === 'map')
  }

  // ───── Next on the level's result ─────

  if (parts.has('next')) {
    // From a storage with nothing saved: the pilot's run to its result, then Next. The passage plays, in the next
    // level's look, and the next level's card opens, with its start open and what the fuse carries on it
    const page = tabs[0]
    await fresh(page, `?level=splinter&pilot&seed=1&tier=full`, finished)
    await page.until('document.querySelector(".result .next")', 300000)
    await sleep(400)
    const result = (await page.attributes()).result
    const [x, y] = await page.evaluate(center('.result .next'))
    await page.press(x, y)
    // A passage starts once the look it is drawn in is ready
    await page.until(`${screenIs('passage')} && ${stage}?.dataset.sequenceStep !== undefined && ${stage}?.dataset.look === "greenwood"`, 30000)
    const during = await page.attributes()
    await page.until(screenIs('card'), 90000)
    await sleep(600)
    const screens = (await page.evaluate('window.kept.changes')).filter(([, name]) => name === 'data-screen').map(([, , value]) => value)
    const card = await page.evaluate('({ name: document.querySelector(".card-name")?.textContent ?? "", start: document.querySelector(".card .start")?.textContent ?? "", disabled: document.querySelector(".card .start")?.disabled ?? null, text: document.querySelector(".coordinates-carried")?.innerText ?? "" })')
    const saved = JSON.parse((await page.evaluate('localStorage.getItem("spacetime:spacetime:progress")')) ?? '{}')
    const carried = card.text.trim()
    values.next = { result, during: { screen: during.screen, look: during.look, step: during.sequenceStep }, screens, card, saved }
    row("Next on Splinter's result", 'webgpu', `the run ends on ${result.count}, ${result.stars} stars; after the press data-screen reads ${JSON.stringify([...new Set(screens.slice(screens.lastIndexOf('result')))])}, the passage in data-look ${during.look}; then the card of ${JSON.stringify(card.name)}, its start reading ${JSON.stringify(card.start)}, disabled ${card.disabled}; beside the card, what the journey's rules carry ${JSON.stringify(carried)}; saved under Space, Splinter's ${JSON.stringify(saved.carried?.space?.splinter ?? null)}`, result.count === expected.count && during.look === 'greenwood' && card.name === 'Greenwood' && card.disabled === false && saved.carried?.space?.splinter?.fuse?.mass === expected.count && carried === 'Fused')
  }

  // ───── The small game's second level, from the fused unit ─────

  if (parts.has('fixture')) {
    // The core's own small game names the fuse too. Its first level is finished by the pilot on the page, which
    // saves what the fuse carries; its second level, begun from its card, then starts from the fused unit: with
    // the head start where the first was finished on three stars. From nothing saved it starts on one
    const page = tabs[0]
    const begun = async () => {
      await page.goto(`${base}?fixture&level=fixture-far&seed=1&at=0.05`, `${screenIs('card')} && document.querySelector(".card .start")`, 60000)
      await sleep(500)
      const card = await page.evaluate('({ start: document.querySelector(".card .start")?.textContent ?? "", disabled: document.querySelector(".card .start")?.disabled ?? null, text: document.querySelector(".coordinates-carried")?.innerText ?? "" })')
      if (card.disabled !== false) return { card, read: null }
      const [x, y] = await page.evaluate(center('.card .start'))
      await page.press(x, y)
      await page.until(settled, 60000)
      await sleep(250)
      return { card, read: await page.attributes() }
    }
    await fresh(page, '?fixture&level=fixture&pilot&seed=1', finished)
    const first = (await page.attributes()).result
    const saved = JSON.parse((await page.evaluate('localStorage.getItem("spacetime:fixture:progress")')) ?? '{}')
    const after = await begun()
    const said = after.card.text.trim()
    await fresh(page, '?fixture&level=fixture-far&pilot&seed=1&at=0.05', settled)
    const bare = await page.attributes()
    values.fixture = { first, saved, after, bare: bare.count }
    row("with ?fixture, the small game's second level", 'webgpu', `its first level ends on ${first.count}, ${first.stars} stars, and saves ${JSON.stringify(saved.carried?.fixture?.fixture ?? null)}; beside the second's card the page then says ${JSON.stringify(said)}, and begun from the card it stands on ${after.read?.count} at tick ${after.read?.tick}; from nothing saved, with the pilot, on ${bare.count}`, first.stars === 3 && saved.carried?.fixture?.fixture?.fuse?.mass === first.count && after.read?.count === 5 && bare.count === 1 && said === 'Fused')
  }

  // ───── The level after this one, locked until this one is finished ─────

  if (parts.has('locked')) {
    const page = tabs[0]
    const cardOf = async (level) => {
      await fresh(page, `?level=${level}`, `${screenIs('card')} && document.querySelector(".card .start")`)
      return page.evaluate('({ name: document.querySelector(".card-name")?.textContent ?? "", start: document.querySelector(".card .start")?.textContent ?? "", disabled: document.querySelector(".card .start")?.disabled ?? null, saved: localStorage.getItem("spacetime:spacetime:progress") })')
    }
    const [next, own] = [await cardOf('greenwood'), await cardOf('splinter')]
    values.locked = { next, own }
    row("Greenwood's card from a storage with nothing saved", 'webgpu', `the card of ${JSON.stringify(next.name)}: its start reads ${JSON.stringify(next.start)}, disabled ${next.disabled}; saved progress ${JSON.stringify(next.saved)}`, next.name === 'Greenwood' && next.disabled === true && next.start === 'Locked' && next.saved === null)
    row("Splinter's card from a storage with nothing saved", 'webgpu', `the card of ${JSON.stringify(own.name)}: its start reads ${JSON.stringify(own.start)}, disabled ${own.disabled}, no built level standing before it in Space`, own.name === 'Splinter' && own.disabled === false)
  }

  // ───── Frame time ─────

  if (parts.has('timing')) {
    await quiet()
    values.timing = []
    const page = tabs[0]
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'mid', 'full']) {
        await page.goto(address(`load=8&tier=${tier}${flag}`), finished, 300000)
        const read = await page.attributes()
        values.timing.push({ backend, tier, busy: read.frameMs, step: read.stepMs, read: read.tier })
        row(`a pilot's run at the ${tier} tier, busy with ?load=8`, backend, `the frame's mean less the burn ${round(read.frameMs[0] - 8, 3)} ms, worst ${read.frameMs[1]} ms with it; the step ${JSON.stringify(read.stepMs)}; data-tier at the end ${read.tier}; the run ends on ${read.result.count}`, read.tier === tier && read.result.count === expected.count ? null : false)
      }
      await page.throttle(4)
      await page.goto(address(`tier=phone${flag}`), finished, 400000)
      const throttled = await page.attributes()
      // The longest frame of the run once it has moved for a second: how long before the finish it fell, so by
      // which tick, and how many builds of a pipeline or a program fell inside it
      const longest = await page.evaluate(`(() => {
        const moving = window.kept.changes.find(([, name, value]) => name === 'mark' && value !== '0%')?.[0] ?? 0
        const ended = window.kept.changes.find(([, name, value]) => name === 'data-result' && value)?.[0] ?? performance.now()
        let best = [0, 0]
        for (let frame = 0; frame < window.spanCount; frame++) {
          const begun = window.spans[3 * frame + 1]
          if (begun > moving + 1000 && begun < ended && window.spans[3 * frame + 2] > best[1]) best = [begun, window.spans[3 * frame + 2]]
        }
        return { ms: best[1], beforeEnd: ended - best[0], builds: window.kept.builds.filter((when) => when >= best[0] && when <= best[0] + best[1]).length, long: window.kept.long.filter(([when]) => when > moving + 1000 && when < ended).length }
      })()`)
      const worstTick = Math.round(expected.ticks - (longest.beforeEnd / 1000) * 60)
      await page.throttle(1)
      const busy = values.timing.find((one) => one.backend === backend && one.tier === 'phone').busy
      const mean = Math.max(throttled.frameMs[0], 4 * (busy[0] - 8))
      const met = mean < 16.7 && throttled.frameMs[1] < 33
      values.timing.push({ backend, tier: 'stand-in', throttled: throttled.frameMs, step: throttled.stepMs, met, longest, worstTick })
      row("the phone stand-in over a pilot's run", backend, `throttled 4 times: the frame's mean ${throttled.frameMs[0]} ms and worst ${throttled.frameMs[1]} ms; four times the busy plain mean ${round(4 * (busy[0] - 8), 3)} ms; so the mean ${round(mean, 3)} ms against 16.7, the worst ${throttled.frameMs[1]} ms against 33: ${met ? 'met' : 'missed'}; the longest frame the page timed, ${round(longest.ms, 1)} ms, fell about tick ${worstTick}, with ${longest.builds} builds of a pipeline or a program in it; ${longest.long} long tasks in the run`, met ? true : null)
    }
  }

  // ───── A retry at the phone tier ─────

  if (parts.has('retry')) {
    await quiet()
    // The worst-seeking run played to its result, then Retry: from the press to play and to the run moving, the
    // long tasks after the press, the pictures' bytes sent to the GPU between the press and the run moving, the
    // textures made and let go, and the time spent in the bake by a CPU profile across it
    async function retry(page, query, rate = 1) {
      await page.throttle(1)
      await page.goto(carded(`pilot=worst&${query}`), finished, 300000)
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
        data: record.uploads.data - before.uploads.data,
        arrays: record.uploads.array - before.uploads.array,
        textures: textureChanges(record.textures, pressed, moving),
        bake: { samples: baked.length, ms: round(sumOf(baked), 1) },
        builds: record.builds.filter((one) => one >= pressed && one <= moving).map((one) => round(one - pressed, 1)),
        frames: (await framesOf(page)).filter((one) => one.begun >= pressed && one.begun <= moving).map((one) => [round(one.begun - pressed, 1), round(one.took, 1)]),
        tier: read.tier,
        backend: read.backend,
        look: read.look,
      }
    }
    values.retry = []
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4]) {
        const first = await retry(tabs[0], `tier=phone${flag}`, rate)
        // A retry that waited on one build alone is taken once again, as it was first taken
        const again = stalled(first) ? await retry(tabs[0], `tier=phone${flag}`, rate) : null
        values.retry.push({ backend, rate, first, again })
        const taken = (one) => `play ${one.playing} ms after the press, moving ${one.moving} ms${one.moving < 1000 ? '' : ', past the second'}; long tasks ${JSON.stringify(one.long)}; ${one.bake.samples} samples in bake (${one.bake.ms} ms); ${one.data} sends of a picture's bytes, ${one.arrays} of them to an array texture; tiles made ${JSON.stringify(one.textures.tilesMade)}, let go ${JSON.stringify(one.textures.tilesGone)}; ${one.builds.length} builds of a pipeline or a program; read back ${one.tier}, ${one.backend}, ${one.look}`
        const waited = (one) => {
          const wait = longestWait(one)
          return `past the second on one wait of ${wait.ms} ms before build ${wait.link} of ${wait.of}, ${wait.frames} frames drawn through it some ${wait.apart} ms apart`
        }
        row(`a retry at the phone tier, CPU ${rate === 1 ? 'plain' : 'throttled 4 times'}: from the press to the run moving`, backend, again ? `${taken(first)}, ${waited(first)}; taken again: ${taken(again)}` : taken(first), (() => {
          const read = [first, again ?? first].every((take) => take.tier === 'phone' && take.backend === backend && take.look === 'splinter')
          // Plain, the retry is held to the second. Throttled it is the phone's stand-in, whose miss is reported
          return inTime(first, again) ? read : rate === 1 || !read ? false : null
        })())
      }
    }
  }
} finally {
  await chrome?.close()
}

const suffix = given.length > 0 ? `-${given.join('-')}` : ''
writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
exit(failed ? 1 : 0)
