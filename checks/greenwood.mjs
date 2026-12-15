// The checks of Greenwood's look. Each prints a row of one table, which is saved beside the screenshots, under
// checks/shots/greenwood/.
//
//   node --experimental-strip-types checks/greenwood.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are tree, weights, result, moments, without, variants, still, flash, measure, cycle, lose, bytes, order, lod,
// squads, captain, rig, treeshots, step, heap, profile, timing, retry and bands, all of them unless some are named.
// step, heap, profile, timing, retry and bands time the page or read its heap, so they are run while nothing else
// is at work, each on one tab.
//
// tree and weights are read in Node alone: the tree's skin is made from the look with stand-ins for what the stage
// hands it, told a share of its rope and read back from the matrix of the object it names tree. The rest load the
// level with the pilot on seed 1, on WebGPU and with ?webgl, and read the page's read-out and its pictures. A hold
// is reached in the run's own time, so a late one takes most of a minute.
import { mkdirSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { Vector3 } from 'three/webgpu'
import { createRun, emptyProgress, record as recorded, startOf, tickLength, writeProgress } from '../src/core/index.ts'
import { banked } from '../src/core/render/strip/banked.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const inNode = ['tree', 'weights']
const pictured = ['result', 'moments', 'without', 'variants', 'still', 'flash', 'measure', 'cycle', 'lose', 'bytes', 'order', 'lod', 'squads', 'captain', 'rig', 'treeshots']
const timed = ['step', 'heap', 'profile', 'timing', 'retry', 'bands']
const all = [...inNode, ...pictured, ...timed]
for (const part of given) {
  if (all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}`)
  exit(2)
}
const parts = new Set(given.length > 0 ? given : all)
const shots = fileURLToPath(new URL('./shots/greenwood/', import.meta.url))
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
const variants = ['dawn', 'grey', 'red']
// What the look gives, by the names ?without= and data-plain know them by
const gives = ['backdrop', 'light', 'ground', 'scenery', 'air', 'finale', 'skins.units', 'skins.bodies.sentry', 'skins.bodies.soldier', 'skins.bodies.horde', 'skins.shots', 'skins.gates', 'skins.walls', 'skins.blockers.default', 'skins.blockers.rope', 'skins.setPieces.tree', 'skins.boss', 'skins.labels', 'skins.sparks.gate', 'skins.sparks.break', 'skins.sparks.collapse', 'tiles.ridges', 'pipeline.grade', 'pipeline.shafts']
// Two pictures against the difference between two loads of one of them: the same, or apart
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const differs = (floor, across) => floor.mean <= 1 && (across.mean > floor.mean + 4 || across.share > floor.share + 0.01)
const told = (found, edge = false) => `mean ${round(found.mean)}, share ${round(found.share, 5)}${edge ? `, edge-aware ${round(found.edge, 5)}` : ''}`
const loud = (line) => /^(exception|log error|error|warning)/.test(line) && !line.includes('THREE.Clock') && !/favicon|status of 404/.test(line)
const mib = (bytes) => round(bytes / 2 ** 20, 2)
const ofLook = (plain) => (plain ?? []).filter((name) => gives.includes(name))

// ───── The run, here as the page plays it ─────

const greenwood = game.journeys.flatMap((journey) => journey.levels).find((level) => level.id === 'greenwood')
const critical = greenwood.play.stars[1]
// The rope that holds the tree: the blocker of the level that frees its one set piece
const ropeAt = greenwood.play.blockers.findIndex((blocker) => blocker.frees?.setPieces?.includes(0))
const ropeWhole = greenwood.play.blockers[ropeAt].count
// The groups of bodies whose skin has a figure, the sentries and the soldiers, and the horde's, which has none
const figured = greenwood.play.bodies.map((group) => group.cast !== 'horde')
const hordeGroup = greenwood.play.bodies.findIndex((group) => group.cast === 'horde')
// How far along the strip the near band reaches from the rig at each tier
const nearBand = { full: 30, mid: 25, phone: 20 }
const squadCap = { full: 4, mid: 2, phone: 0 }
// The pilot's run on seed 1, with what the checks choose their holds by: its cues; after each tick the share of
// the tree's rope that is left, how many of the horde stand, and which groups of a figure's bodies have a body in
// each tier's near band, measured along the strip from where the rig stands, as the crowds' drawer sorts them
function played() {
  const run = createRun(greenwood, { ...startOf(game, greenwood, emptyProgress), seed: 1, pilot: true })
  const cues = []
  const rope = []
  const horde = []
  const near = { full: [], mid: [], phone: [] }
  // The bodies by their cast and by the band the full tier draws them in: near, middle and far
  const banded = []
  let read = 0
  while (!run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    read = run.cues.read(read, (kind, s, x, amount, tick) => cues.push({ kind, tick, amount }))
    const world = run.world
    const depth = world.depth[1]
    const turned = world.turned >= 0 ? Math.min(1, (run.tick - world.turned) / 90) : 0
    const distance = (11.3 + (38 - 11.3) * turned) * (1 + 0.025 * depth)
    const elevation = ((45 + (24 - 45) * turned) * Math.PI) / 180
    const rigS = world.centre.s - depth * (1 - turned) - distance * Math.cos(elevation)
    const blocker = world.blockers[ropeAt]
    rope[run.tick] = blocker.broken ? 0 : blocker.count / ropeWhole
    let standing = 0
    const within = { full: new Set(), mid: new Set(), phone: new Set() }
    const byCast = {}
    for (let place = 0; place < world.bodies.count; place++) {
      const group = world.bodies.group[place]
      if (group === hordeGroup) standing++
      const off = Math.abs(world.bodies.s[place] - rigS)
      const cast = greenwood.play.bodies[group]?.cast
      if (cast) (byCast[cast] ??= [0, 0, 0])[off < 30 ? 0 : off < 70 ? 1 : 2]++
      if (!figured[group]) continue
      for (const tier of ['full', 'mid', 'phone']) if (off < nearBand[tier]) within[tier].add(group)
    }
    horde[run.tick] = standing
    banded[run.tick] = byCast
    for (const tier of ['full', 'mid', 'phone']) near[tier][run.tick] = [...within[tier]].sort((a, b) => a - b)
  }
  return { run, cues, rope, horde, near, banded }
}
const piloted = played()
const expected = piloted.run.result
const firstOf = (kind) => piloted.cues.find((cue) => cue.kind === kind)?.tick
const ticksOf = (kind) => piloted.cues.filter((cue) => cue.kind === kind).map((cue) => cue.tick)
// The tick in the middle of the longest stretch through which a tier's near band holds the most groups it ever does
function squadHold(tier) {
  const counts = Array.from(piloted.near[tier], (groups) => groups?.length ?? 0)
  const most = Math.max(...counts)
  let best = { from: 0, to: -1 }
  let from = -1
  for (let tick = 0; tick <= counts.length; tick++) {
    if (counts[tick] === most && from < 0) from = tick
    if (counts[tick] !== most && from >= 0) {
      if (tick - 1 - from > best.to - best.from) best = { from, to: tick - 1 }
      from = -1
    }
  }
  return { most, ...best, tick: Math.round((best.from + best.to) / 2) }
}
// The moments the pictures are taken at
const moments = {
  // A third and two thirds of the way along the course, and the finale, brought on by ?mass= at critical mass
  third: Math.round(expected.ticks / 3),
  twoThirds: Math.round((expected.ticks * 2) / 3),
  // The sentries of the first group stand by the road, ahead of the mass
  sentries: 210,
  // The first soldiers march near, between a pair of gates and the palisade
  early: 490,
  // The barricade stands ahead, and then breaks
  barricade: ticksOf('break')[0] - 50,
  broke: ticksOf('break')[0] + 5,
  // The valley lies open on the right, the ridges across it, and the mass fires on a rope
  valley: 2160,
  // Just past the turn: the great tree leans over the road on its rope, part worn, and the captain stands ahead
  turned: 2401,
  // The tree is down, and what its fall threw up is still in the air
  fell: firstOf('collapse') + 36,
  // The tree's rope whole, a moment before its first hit; part worn; and the last tick before it breaks
  ropeWhole: piloted.rope.findIndex((share, tick) => tick > 0 && share < 1) - 12,
  ropeWorn: 2400,
  ropeLast: piloted.rope.findIndex((share, tick) => tick > 0 && share === 0) - 1,
  // The horde nearest the rig, as the level's test names the tick; and the whole horde standing, before the turn
  // frees it
  hordeNearest: 3223,
  hordeWhole: firstOf('turn') - 9,
}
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
// A heap snapshot of the tab at an address, over a connection of its own to that tab, since the driver keeps
// its messages to itself: each buffer's store of a megabyte or more, with the chain of what holds it, the
// nearest first, as far as six steps out
const port = 9371
async function heldBuffers(url) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  const target = targets.find((one) => one.type === 'page' && one.url === url)
  if (!target) return [{ size: 0, path: `no tab at ${url}` }]
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((done) => socket.addEventListener('open', done, { once: true }))
  let text = ''
  const finished = new Promise((done) =>
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data)
      if (message.method === 'HeapProfiler.addHeapSnapshotChunk') text += message.params.chunk
      if (message.id === 2) done()
    }),
  )
  socket.send(JSON.stringify({ id: 1, method: 'HeapProfiler.enable' }))
  socket.send(JSON.stringify({ id: 2, method: 'HeapProfiler.takeHeapSnapshot', params: { reportProgress: false } }))
  await finished
  socket.close()
  const heap = JSON.parse(text)
  const meta = heap.snapshot.meta
  const nodeWidth = meta.node_fields.length
  const edgeWidth = meta.edge_fields.length
  const [typeAt, nameAt, sizeAt, edgesAt] = ['type', 'name', 'self_size', 'edge_count'].map((field) => meta.node_fields.indexOf(field))
  const [edgeTypeAt, edgeNameAt, toAt] = ['type', 'name_or_index', 'to_node'].map((field) => meta.edge_fields.indexOf(field))
  const nodeTypes = meta.node_types[0]
  const edgeTypes = meta.edge_types[0]
  const { nodes, edges, strings } = heap
  const count = nodes.length / nodeWidth
  // Who holds each node: the node and the edge, read once for every edge
  const holders = Array.from({ length: count }, () => [])
  let edge = 0
  for (let node = 0; node < count; node++) {
    for (let left = nodes[node * nodeWidth + edgesAt]; left > 0; left--, edge += edgeWidth) {
      const type = edgeTypes[edges[edge + edgeTypeAt]]
      if (type === 'weak') continue
      holders[edges[edge + toAt] / nodeWidth].push([node, type === 'element' || type === 'hidden' ? `[${edges[edge + edgeNameAt]}]` : strings[edges[edge + edgeNameAt]]])
    }
  }
  const nameOf = (node) => `${nodeTypes[nodes[node * nodeWidth + typeAt]]} ${strings[nodes[node * nodeWidth + nameAt]]}`.slice(0, 80)
  const found = []
  for (let node = 0; node < count; node++) {
    const size = nodes[node * nodeWidth + sizeAt]
    if (size < 2 ** 20) continue
    const path = []
    let held = node
    for (let steps = 0; steps < 6; steps++) {
      const holder = holders[held].find(([one]) => !/^synthetic/.test(nameOf(one))) ?? holders[held][0]
      if (!holder) break
      path.push(`${String(holder[1])} of ${nameOf(holder[0])}`)
      held = holder[0]
    }
    found.push({ size, node: nameOf(node), path: `${nameOf(node)} <- ${path.join(' <- ')}` })
  }
  return found.sort((a, b) => b.size - a.size)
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
const address = (query) => `${base}?level=greenwood&pilot&seed=1&${query}`
const carded = (query) => `${base}?level=greenwood&seed=1&${query}`
const center = (selector) => `(() => { const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()`
const sinceLastPress = (condition) => `window.kept.changes.some(([at, name, value]) => at > window.kept.presses.at(-1) && ${condition})`
const moved = sinceLastPress('name === "mark" && value !== "0%"')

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
// Before a part that times the page: every tab but the first is emptied, so that no held run draws beside it
async function quiet() {
  for (const page of tabs.slice(1)) await page.goto('about:blank', 'true', 10000)
  await tabs[0].goto('about:blank', 'true', 10000)
  await sleep(500)
}
// Two loads of one held moment, and their difference: a floor
async function floorOf(query, name) {
  const [one, two] = await spread([(page) => hold(page, query, `${name}-a`), (page) => hold(page, query, `${name}-b`)])
  return { one, two, floor: await chrome.compare(one.picture, two.picture) }
}

try {
  // ───── The tree's skin, told of its rope, in Node ─────

  if (parts.has('tree')) {
    // The skin is made from the look as the stage makes it, with stand-ins for what the stage hands it: the
    // look's own palette, the level, and the banked strip the look names. It is handed the level's piece as the
    // rules keep it at the start, armed, and then told a share. The pose is read from the matrix of the object the
    // skin names tree: its second column is the way the trunk points, and the lean is the angle from that to the
    // strip's own upright at its foot
    const look = (await import('../src/games/spacetime/space/greenwood/look/look.ts')).default
    const shape = banked.shape(look.strip, greenwood.play.strip, banked.tuning)
    const context = { palette: look.palette, level: greenwood, shape, play: { tick: 0, alpha: 0, time: 0, count: 0, centre: { s: 0, x: 0, lastS: 0, lastX: 0 } }, quality: { shadows: 'map' } }
    const piece = createRun(greenwood, { ...startOf(game, greenwood, emptyProgress), seed: 1, pilot: true }).world.setPieces[0]
    const upright = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
    const posed = (share) => {
      const skin = look.skins.setPieces.tree(context, 1)
      skin.set(0, piece)
      if (share !== null) skin.bound(0, share)
      const tree = skin.object.getObjectByName('tree')
      const tether = skin.object.getObjectByName('tether')
      const trunk = new Vector3().setFromMatrixColumn(tree.matrix, 1).normalize()
      const foot = new Vector3().setFromMatrixPosition(tree.matrix)
      shape.frame(piece.s + piece.state[0] / 2, piece.x, upright)
      const found = { lean: trunk.angleTo(upright.up), over: trunk.dot(upright.across), back: -trunk.dot(upright.along), foot: foot.toArray().map((one) => round(one, 3)), rope: tether.visible ? round(new Vector3().setFromMatrixColumn(tether.matrix, 0).length(), 4) : null, matrix: tree.matrix.toArray() }
      skin.dispose()
      return found
    }
    const whole = posed(1)
    const half = posed(0.5)
    const last = posed(0.01)
    const untold = posed(null)
    const degrees = (one) => round((one.lean * 180) / Math.PI, 2)
    values.tree = { piece: { s: piece.s, x: piece.x, stage: piece.stage, left: piece.left, state: [...piece.state] }, whole, half, last, untold }
    const apart = (a, b) => Math.max(...a.matrix.map((value, place) => Math.abs(value - b.matrix[place])))
    row(
      "the tree's skin told a share of its rope: 1, a half and a hundredth",
      'node',
      `the trunk leans ${degrees(whole)}, ${degrees(half)} and ${degrees(last)} degrees from the strip's upright at its foot, out over the road by ${round(whole.over, 3)}, ${round(half.over, 3)} and ${round(last.over, 3)} of its length; its rope is drawn ${whole.rope}, ${half.rope} and ${last.rope} thick; read from the matrix of the object named tree, whose foot stands at ${JSON.stringify(whole.foot)}`,
      whole.lean < half.lean && half.lean < last.lean && half.lean - whole.lean > 0.02 && last.lean - half.lean > 0.02 && whole.rope > half.rope && half.rope > last.rope,
    )
    row("the tree's skin told nothing of its rope", 'node', `the trunk leans ${degrees(untold)} degrees, against ${degrees(whole)} told 1; the two matrices differ by at most ${apart(untold, whole)}`, apart(untold, whole) === 0)
  }

  if (parts.has('weights')) {
    const look = (await import('../src/games/spacetime/space/greenwood/look/look.ts')).default
    const rooms = piloted.run.world.units.capacity
    const posedBodies = Object.entries(look.skins.bodies).filter(([, skin]) => 'poses' in skin).map(([name]) => name)
    values.weights = { units: rooms, bodies: piloted.run.world.bodies.capacity, posedBodies }
    row("the height of the posed skins' weights textures, a row an instance the mesh can hold", 'node', `the units take two poses: ${rooms} rows at every tier, the units' room, which no tier changes; the bodies' skins that take poses ${JSON.stringify(posedBodies)}, so no weights texture is made for the ${piloted.run.world.bodies.capacity} bodies' rooms, which would pass 4,096`, rooms <= 4096 && posedBodies.length === 0)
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
      row(`the pilot's run on seed 1 at the ${one.tier} tier`, one.backend, `data-result ${JSON.stringify(result)}; the rules here ${expected.count}, ${expected.stars} stars, ${expected.ticks} ticks; data-look ${one.read.look}, data-tier ${one.read.tier}, data-backend ${one.read.backend}; data-flashes ${one.read.flashes}; ${one.trouble.length} lines of trouble`, result.count === expected.count && result.stars === expected.stars && result.ticks === expected.ticks && one.read.look === 'greenwood' && one.read.tier === one.tier && one.read.backend === one.backend && one.trouble.length === 0)
    }
  }

  // ───── The three moments ─────

  if (parts.has('moments')) {
    const places = [
      ['third', `at=${at(moments.third)}`],
      ['two-thirds', `at=${at(moments.twoThirds)}`],
      ['finale', `mass=${critical}&at=${at(300)}`],
    ]
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'full']) for (const [name, query] of places) jobs.push(async (page) => ({ backend, tier, name, query, ...(await hold(page, `${query}&tier=${tier}${flag}`, `moment-${name}-${backend}-${tier}`)) }))
    values.moments = []
    for (const one of await spread(jobs)) {
      values.moments.push({ backend: one.backend, tier: one.tier, name: one.name, tick: one.read.tick, count: one.read.count, plain: one.read.plain })
      row(`the picture at ${one.name === 'finale' ? `the finale, ?${one.query}` : `${one.name} of the way, tick ${one.read.tick}`}, the ${one.tier} tier`, one.backend, `saved as moment-${one.name}-${one.backend}-${one.tier}.png; count ${one.read.count}; data-plain ${JSON.stringify(one.read.plain)}, of the look's ${JSON.stringify(ofLook(one.read.plain))}; data-tier ${one.read.tier}, data-backend ${one.read.backend}; ${one.trouble.length} lines of trouble`, one.read.look === 'greenwood' && ofLook(one.read.plain).length === 0 && one.read.tier === one.tier && one.read.backend === one.backend && one.trouble.length === 0)
    }
  }

  // ───── What the look gives, each left out ─────

  if (parts.has('without')) {
    // Each name at a moment it shows, at the full tier on WebGPU, against the full picture's floor there
    const tickOf = {
      'skins.bodies.sentry': moments.sentries,
      'skins.sparks.gate': ticksOf('gate')[1] + 6,
      'skins.blockers.default': moments.barricade,
      'skins.sparks.break': moments.broke,
      backdrop: moments.valley,
      'tiles.ridges': moments.valley,
      'skins.shots': moments.valley,
      'skins.blockers.rope': moments.turned,
      'skins.setPieces.tree': moments.turned,
      'skins.boss': moments.turned,
      // The horde stands in the middle band only about the turn, its front some sixty from the rig, and never nearer
      'skins.bodies.horde': moments.turned,
      'skins.sparks.collapse': moments.fell,
    }
    const momentOf = (name) => (name === 'finale' ? `mass=${critical}&at=${at(300)}` : `at=${at(tickOf[name] ?? moments.early)}`)
    // The box a small thing is read in, from the full pictures of its moment, 900 by 600; the whole picture
    // for the rest
    const boxes = {
      backdrop: [560, 0, 900, 240],
      'tiles.ridges': [560, 0, 900, 240],
      'skins.units': [440, 450, 580, 550],
      'skins.bodies.sentry': [480, 245, 560, 300],
      'skins.bodies.soldier': [400, 160, 500, 230],
      'skins.bodies.horde': [400, 40, 540, 110],
      'skins.shots': [330, 180, 600, 340],
      'skins.walls': [430, 150, 520, 600],
      'skins.blockers.default': [340, 255, 440, 300],
      'skins.blockers.rope': [330, 190, 400, 260],
      'skins.boss': [420, 75, 480, 145],
      'skins.labels': [290, 290, 660, 490],
      'skins.sparks.gate': [520, 520, 640, 600],
      'skins.sparks.break': [300, 400, 400, 480],
      'skins.sparks.collapse': [480, 0, 620, 80],
    }
    // A collapse has no plain spark: with the look's left out none is thrown, and data-plain has none to name
    const unnamed = ['skins.sparks.collapse']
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
      const box = boxes[one.name]
      const across = await chrome.compare(full.one.picture, one.picture, box)
      const floor = box ? await chrome.compare(full.one.picture, full.two.picture, box) : full.floor
      values.without[one.name] = { box, across, floor, plain: one.read.plain }
      row(`?without=${one.name}`, 'webgpu', `at ${momentOf(one.name)}, tick ${one.read.tick}${box ? `, in the box ${JSON.stringify(box)}` : ''}: against the full picture ${told(across)}, its floor ${told(floor)}; data-plain names it ${one.read.plain.includes(one.name)}${unnamed.includes(one.name) ? ', there being no plain spark for a collapse to fall back on' : ''}`, differs(floor, across) && (one.read.plain.includes(one.name) || unnamed.includes(one.name)))
    }
  }

  // ───── The variants ─────

  if (parts.has('variants')) {
    const query = `at=${at(moments.valley)}&tier=full`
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
    const [grey, red] = [found.find((one) => one.variant === 'grey'), found.find((one) => one.variant === 'red')]
    const across = await chrome.compare(grey.picture, red.picture)
    row('?variant=grey against ?variant=red', 'webgpu', told(across), differs(first.floor, across))
  }

  // ───── Held, the picture stands still ─────

  if (parts.has('still')) {
    const jobs = []
    for (const [backend, flag] of backends)
      for (const tier of ['phone', 'full'])
        jobs.push(async (page) => {
          const first = await hold(page, `at=${at(moments.valley)}&tier=${tier}${flag}`, `still-${backend}-${tier}`)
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
    // Over a whole pilot's run, with motion stilled and not: what the flash rule passed, and the shake
    const runs = []
    for (const [backend, flag] of backends)
      for (const stilled of [true, false])
        runs.push(async (page) => {
          await page.goto(address(`tier=full${flag}${stilled ? '&motion=reduce' : ''}`), finished, 300000)
          return { backend, stilled, read: await page.attributes() }
        })
    values.flash = { runs: [], seconds: [] }
    for (const one of await spread(runs)) {
      values.flash.runs.push({ backend: one.backend, stilled: one.stilled, flashes: one.read.flashes, shake: one.read.shake })
      row(`a pilot's run${one.stilled ? ' with ?motion=reduce' : ''}: data-flashes and data-shake at its end`, one.backend, `data-flashes ${one.read.flashes}, data-shake ${one.read.shake}; the run's cues that ask for a flash: the turn at tick ${firstOf('turn')} and the collapse at tick ${firstOf('collapse')}; the count never reaches critical mass, ${critical}, on the pilot's run`, one.stilled ? one.read.flashes === 0 && one.read.shake === 0 : one.read.flashes <= 3)
    }
    // The brightest second is the one about the tree's fall, whose flash is the strongest the pilot's run asks
    // for: held on every tick from ten before the collapse to fifty after, how often the whole picture's mean
    // brightness jumps by more than a tenth of its range from one tick to the next; and the same with motion stilled
    const from = firstOf('collapse') - 10
    for (const stilled of [false, true]) {
      const ticks = Array.from({ length: 61 }, (_, place) => from + place)
      const found = await spread(ticks.map((tick) => async (page) => ({ tick, ...(await hold(page, `at=${at(tick)}&tier=full${stilled ? '&motion=reduce' : ''}`, '')) })))
      const means = []
      for (const one of found) means.push((await chrome.rows(one.picture, 0, 600)).mean)
      const jumps = []
      for (let place = 1; place < means.length; place++) if (Math.abs(means[place] - means[place - 1]) > 25.5) jumps.push(ticks[place])
      const steps = means.slice(1).map((mean, place) => Math.abs(mean - means[place]))
      const flashes = found.at(-1).read.flashes
      values.flash.seconds.push({ stilled, from, means: means.map((one) => round(one, 2)), jumps, flashes })
      row(`the second about the tree's fall${stilled ? ' with ?motion=reduce' : ''}: the whole picture's brightness, a hold on every tick from tick ${from} to ${from + 60}`, 'webgpu', `jumps of more than a tenth of its range at ticks ${JSON.stringify(jumps)}; the mean from ${round(Math.min(...means), 1)} to ${round(Math.max(...means), 1)}, the largest step between two ticks ${round(Math.max(...steps), 2)} at tick ${ticks[steps.indexOf(Math.max(...steps)) + 1]}; data-flashes ${flashes} at the last hold`, stilled ? jumps.length === 0 && flashes === 0 : jumps.length <= 3 && flashes <= 3)
    }
  }

  // ───── The tile's seam and loop, as the stage measures them ─────

  if (parts.has('measure')) {
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'mid', 'full']) jobs.push(async (page) => ({ backend, tier, ...(await hold(page, `at=3&measure&tier=${tier}${flag}`, null)) }))
    values.measure = []
    for (const one of await spread(jobs)) {
      const tilesPlain = one.read.plain.filter((name) => name.startsWith('tiles.'))
      values.measure.push({ backend: one.backend, tier: one.tier, seam: one.read.seam, loop: one.read.loop, plain: one.read.plain })
      row(`the ridges' tile: data-seam and data-loop with ?measure, ${one.tier === 'phone' ? 'baked at the phone tier' : `live at the ${one.tier} tier`}`, one.backend, `${round(one.read.seam, 4)} and ${one.read.loop}; data-tier read back ${one.read.tier}; tiles drawn plain ${JSON.stringify(tilesPlain)}; ${one.trouble.length} lines of trouble`, one.read.tier === one.tier && one.read.backend === one.backend && tilesPlain.length === 0 && one.read.seam >= 0 && one.read.seam <= 1 && one.read.loop === 0 && one.trouble.length === 0)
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
        // The finale's column is hidden until critical mass, so it is built ahead with the rest and not again:
        // with the scenery left out the count is read with the finale up from the start
        const [up, twenty, forty] = await spread([`mass=${critical}&at=${at(moments.early)}&tier=${tier}&without=scenery&cycle=20${flag}`, `at=${at(moments.early)}&tier=${tier}&cycle=20${flag}`, `at=${at(moments.early)}&tier=${tier}&cycle=40${flag}`].map(cycled))
        values.cycle[`${backend}-${tier}`] = { up: up.read.cycle, twenty: twenty.read.cycle, forty: forty.read.cycle }
        const sound = (one, cycles) => one.read.cycle.cycles === cycles && one.read.look === 'greenwood' && one.read.tier === tier && one.trouble.length === 0
        row(`with ?cycle=20 at the ${tier} tier, the scenery left out and the finale up from the start by ?mass=${critical}`, backend, `data-cycle ${JSON.stringify(up.read.cycle)}, geometries and textures, before and after; ${up.trouble.length} lines of trouble`, sound(up, 20) && up.read.cycle.before.join() === up.read.cycle.after.join())
        row(
          `with ?cycle=20 and ?cycle=40 at the ${tier} tier, the scenery in, with its large pieces`,
          backend,
          `data-cycle ${JSON.stringify(twenty.read.cycle)} and ${JSON.stringify(forty.read.cycle)}: the textures as before, the geometries ${twenty.read.cycle.before[0] - twenty.read.cycle.after[0]} fewer after twenty and ${forty.read.cycle.before[0] - forty.read.cycle.after[0]} fewer after forty`,
          sound(twenty, 20) && sound(forty, 40) && twenty.read.cycle.after.join() === forty.read.cycle.after.join() && twenty.read.cycle.after[1] === twenty.read.cycle.before[1] && twenty.read.cycle.after[0] <= twenty.read.cycle.before[0],
        )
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
      const [full, none] = await spread(['', '&without=tiles.ridges'].map((alone) => (page) => hold(page, `${query}${flag}${alone}`, null)))
      const less = full.read.textureBytes - none.read.textureBytes
      // Arithmetic: a baked loop is 64 frames, four bytes a pixel, with its mip chain a third more
      const loop = (size) => (size * size * 4 * 64 * 4) / 3
      values.bytes[backend] = { full: full.read.textureBytes, none: none.read.textureBytes, plain: full.read.plain }
      row(
        "the ridges' tile: its bytes at the phone tier",
        backend,
        `data-texture-bytes ${mib(full.read.textureBytes)} MiB with the look drawn, ${mib(none.read.textureBytes)} MiB with the tile left out: the tile holds ${mib(less)} MiB; one loop 256 across by arithmetic, with its mip chain, ${mib(loop(256))} MiB; the look lays one moving tile, so it is baked at the first size; no tile refused: data-plain ${JSON.stringify(full.read.plain.filter((name) => name.startsWith('tiles.')))}`,
        full.read.tier === 'phone' && full.read.plain.every((name) => !name.startsWith('tiles.')) && less > 0 && Math.abs(less - loop(256)) < 2 ** 16 && less <= 32 * 2 ** 20,
      )
    }
  }

  // ───── The tile on the card's path and on the pilot's ─────

  if (parts.has('order')) {
    // The look lays one tile, the ridges, and one part asks for it, the backdrop, which a card builds too: so on
    // either path it is the first and only tile asked for. Shown at each tier: the level opened on its card and
    // begun from the card's own control, and the level loaded straight into the pilot's run, each held at three
    // seconds, with the tile and with it left out. The tile's bytes are the difference on each path
    values.order = []
    // Greenwood stands after Splinter in Space, so on a device that has never played its card is locked: the page
    // is first handed a save in which Splinter is finished on one star and carries nothing on, made by the core's
    // own functions, so that Greenwood is open and starts as it does from nothing
    const unlocked = writeProgress(recorded(emptyProgress, 'space', 'splinter', { finished: true, count: 1, stars: 1, ticks: 1, progress: 1 }, {}))
    const viaCard = async (page, query) => {
      await page.goto(carded(query), `${stage}?.dataset.screen === "card" && document.querySelector(".card .start")`, 60000)
      if (await page.evaluate('document.querySelector(".card .start").disabled')) {
        await page.evaluate(`localStorage.setItem("spacetime:spacetime:progress", ${JSON.stringify(unlocked)})`)
        await page.goto(carded(query), `${stage}?.dataset.screen === "card" && document.querySelector(".card .start")`, 60000)
      }
      await sleep(600)
      const card = await page.attributes()
      const [x, y] = await page.evaluate(center('.card .start'))
      await page.press(x, y)
      await page.until(settled, 60000)
      await sleep(250)
      return { card, read: await page.attributes(), trouble: page.log.filter(loud) }
    }
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'mid', 'full']) {
        const query = `at=3&tier=${tier}${flag}`
        const [pilot, pilotNone, card, cardNone] = await spread([(page) => hold(page, query, null), (page) => hold(page, `${query}&without=tiles.ridges`, null), (page) => viaCard(page, query), (page) => viaCard(page, `${query}&without=tiles.ridges`)])
        const onPilot = pilot.read.textureBytes - pilotNone.read.textureBytes
        const onCard = card.read.textureBytes - cardNone.read.textureBytes
        const tiles = (read) => (read.plain ?? []).filter((name) => name.startsWith('tiles.'))
        values.order.push({ backend, tier, pilot: pilot.read.textureBytes, pilotNone: pilotNone.read.textureBytes, card: card.read.textureBytes, cardNone: cardNone.read.textureBytes, atCard: { screen: card.card.screen, look: card.card.look, plain: card.card.plain, bytes: card.card.textureBytes } })
        row(
          `the ridges' tile at the ${tier} tier, on the pilot's path and on the card's`,
          backend,
          `straight into the pilot's run: data-texture-bytes ${mib(pilot.read.textureBytes)} MiB, ${mib(pilotNone.read.textureBytes)} MiB with the tile left out, the tile ${mib(onPilot)} MiB, tiles in data-plain ${JSON.stringify(tiles(pilot.read))}; from the card: on the card data-look ${card.card.look}, data-plain ${card.card.plain ? JSON.stringify(card.card.plain) : 'not read out there'}; held in the run begun from it ${mib(card.read.textureBytes)} MiB, ${mib(cardNone.read.textureBytes)} MiB with the tile left out, the tile ${mib(onCard)} MiB, tiles in data-plain ${JSON.stringify(tiles(card.read))}; ${pilot.trouble.length + card.trouble.length} lines of trouble`,
          onPilot > 0 && onPilot === onCard && tiles(pilot.read).length === 0 && tiles(card.read).length === 0 && tiles(card.card).length === 0 && pilot.read.tier === tier && card.read.tier === tier,
        )
      }
    }
  }

  // ───── The large pieces, the squads and the captain ─────

  if (parts.has('lod')) {
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'full']) jobs.push(async (page) => ({ backend, tier, ...(await hold(page, `at=${at(600)}&tier=${tier}${flag}`, null)) }))
    values.lod = []
    for (const one of await spread(jobs)) {
      values.lod.push({ backend: one.backend, tier: one.tier, lod: one.read.lod })
      row(`data-lod at the ${one.tier} tier, held at tick ${one.read.tick}`, one.backend, `${JSON.stringify(one.read.lod)}: ${one.read.lod[0]} of the seven giants stand at their near form and ${one.read.lod[1]} at their far one`, one.read.lod[0] > 0 && one.read.lod[1] > 0 && one.read.lod[0] + one.read.lod[1] === 7)
    }
  }

  if (parts.has('squads')) {
    // Greenwood never has more than two groups of a figure's bodies near at once, so each tier is held where its
    // own near band holds the most it ever does, and reads as many squads as groups stand near there, up to its
    // cap; the phone tier, whose cap is none, is held at both of those ticks. Which groups stand near is worked
    // out here from the rules, along the strip from where the rig stands
    const holds = { full: squadHold('full'), mid: squadHold('mid') }
    const groupsAt = (tier, tick) => piloted.near[tier][tick]
    const loads = [
      ['full', holds.full.tick],
      ['mid', holds.mid.tick],
      ['phone', holds.full.tick],
      ['phone', holds.mid.tick],
    ]
    const jobs = []
    for (const [backend, flag] of backends) for (const [tier, tick] of loads) jobs.push(async (page) => ({ backend, tier, tick, ...(await hold(page, `at=${at(tick)}&tier=${tier}${flag}`, tier === 'full' ? `squads-${backend}` : null)) }))
    values.squads = { holds, loads: [] }
    for (const tier of ['full', 'mid']) row(`where the ${tier} tier's near band, ${nearBand[tier]} along the strip from the rig, holds the most groups of a figure's bodies`, 'node', `${holds[tier].most} at once, from tick ${holds[tier].from} to ${holds[tier].to}: the groups ${JSON.stringify(groupsAt(tier, holds[tier].tick))} of the level's bodies at tick ${holds[tier].tick}, the hold`, null)
    for (const one of await spread(jobs)) {
      const standing = groupsAt(one.tier, one.tick)
      const wanted = Math.min(squadCap[one.tier], standing.length)
      values.squads.loads.push({ backend: one.backend, tier: one.tier, tick: one.tick, draws: one.read.draws, motion: one.read.motion, bodies: one.read.instances.bodies, standing })
      row(`data-draws and data-motion at the ${one.tier} tier, held at tick ${one.tick}`, one.backend, `data-draws ${JSON.stringify(one.read.draws)}: ${one.read.draws[1]} squads, with the groups ${JSON.stringify(standing)} of a figure's bodies in this tier's near band and a cap of ${squadCap[one.tier]}; data-motion ${JSON.stringify(one.read.motion)}, whose second number is the spread of the phases within a squad, none where it is in step; data-instances bodies ${JSON.stringify(one.read.instances.bodies)}`, one.read.tier === one.tier && one.read.draws[1] === wanted && one.read.motion[1] === 0)
    }
  }

  if (parts.has('captain')) {
    // The captain at three held ticks before the turn, half his standing clip apart and a whole one: his bones
    // as the page poses them, and his picture in the box he stands in, found by the page's own camera. The rig
    // moves between the holds too, so the bones are what shows the picture's change to be his
    const clip = 192
    const first = 2200
    const seen = `(async () => {
      const state = await window.root()
      if (!state) return null
      let found = null
      state.scene.traverse((o) => { if (o.isSkinnedMesh && !o.geometry?.attributes?.crowdOwn && o.visible && o.skeleton?.getBoneByName('spearTip')) found = o })
      if (!found) return null
      const V = state.camera.position.constructor
      const foot = new V().setFromMatrixPosition(found.matrixWorld)
      const top = foot.clone().add(new V().setFromMatrixColumn(found.matrixWorld, 1).multiplyScalar(1.9))
      const onScreen = (point) => { const one = point.clone().project(state.camera); return [(one.x + 1) / 2 * state.size.width, (1 - one.y) / 2 * state.size.height] }
      const bones = Object.fromEntries(['armL', 'head', 'chest'].map((name) => [name, found.skeleton.getBoneByName(name).quaternion.toArray()]))
      return { bones, foot: onScreen(foot), top: onScreen(top) }
    })()`
    const found = await spread(
      [first, first + clip / 2, first + clip].map((tick) => async (page) => {
        const held = await hold(page, `at=${at(tick)}&tier=full`, `captain-${tick}`)
        return { tick, ...held, seen: await page.evaluate(seen) }
      }),
    )
    const [a, half, whole] = found
    const far = (one, two) => Math.max(...Object.keys(one.seen.bones).flatMap((name) => one.seen.bones[name].map((value, place) => Math.abs(value - two.seen.bones[name][place]))))
    const corners = [a, half].flatMap((one) => [one.seen.foot, one.seen.top])
    const box = [Math.max(0, Math.floor(Math.min(...corners.map(([x]) => x)) - 30)), Math.max(0, Math.floor(Math.min(...corners.map(([, y]) => y)) - 8)), Math.min(900, Math.ceil(Math.max(...corners.map(([x]) => x)) + 30)), Math.min(600, Math.ceil(Math.max(...corners.map(([, y]) => y)) + 8))]
    const across = await chrome.compare(a.picture, half.picture, box)
    values.captain = { ticks: found.map((one) => one.tick), seen: found.map((one) => one.seen), box, across }
    row(`the captain at ticks ${a.tick} and ${half.tick}, half his standing clip apart`, 'webgpu', `his left arm, head and chest are turned differently, by at most ${round(far(a, half), 4)} in a quaternion's part; a whole clip on, at tick ${whole.tick}, they differ by ${round(far(a, whole), 6)}; his picture in the box ${JSON.stringify(box)}, where he stands at both holds: ${told(across)}`, far(a, half) > 0.01 && far(a, whole) < 0.001 && across.mean > 0)
  }

  // ───── The rig ─────

  if (parts.has('rig')) {
    // The rig never yaws, before, through and after the turn, and the cross at the mass's centre stands higher in
    // the picture after it; and a picture after the turn, with no cross
    const holds = [
      ['before', 38],
      ['through', 40.75],
      ['after', 44],
    ]
    values.rig = []
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        const seen = await spread([...holds.map(([name, second]) => (page) => hold(page, `debug&at=${second}&tier=${tier}${flag}`, `rig-${name}-${backend}-${tier}-debug`)), (page) => hold(page, `at=44&tier=${tier}${flag}`, `turn-after-${backend}-${tier}`)])
        const crosses = []
        for (const [place, [name]] of holds.entries()) {
          const one = seen[place]
          // The cross is drawn in the scene, so the look's haze, its grade and its shafts of sun lie over it and
          // pale it: it is found as what is near a paled magenta, widely
          const cross = await chrome.find(one.picture, [255, 70, 245], 75)
          crosses.push(cross)
          values.rig.push({ backend, tier, name, rig: one.read.rig, cross })
          row(`rig at a hold ${name} the turn (tick ${one.read.tick}) at the ${tier} tier`, backend, `data-rig ${JSON.stringify(one.read.rig)}; the cross's centroid at row ${cross.count ? round(cross.centroid[1], 1) : 'none'}`, Math.abs(one.read.rig.yaw) < 1e-6 && one.read.rig.fastest <= 30 && one.read.tier === tier)
        }
        row(`the cross after the turn stands higher than before it, at the ${tier} tier`, backend, `rows ${crosses[0].count ? round(crosses[0].centroid[1], 1) : 'none'} before, ${crosses[2].count ? round(crosses[2].centroid[1], 1) : 'none'} after; road in view ahead after the turn ${seen[2].read.rig.ahead} seconds; the picture after the turn saved as turn-after-${backend}-${tier}.png, units by band there ${JSON.stringify(seen[3].read.instances.units)}`, crosses[0].count > 0 && crosses[2].count > 0 && crosses[2].centroid[1] < crosses[0].centroid[1])
      }
    }
  }

  // ───── The tree and its rope, live ─────

  if (parts.has('treeshots')) {
    const holds = [
      ['whole', moments.ropeWhole],
      ['worn', moments.ropeWorn],
      ['last', moments.ropeLast],
    ]
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'full']) for (const [name, tick] of holds) jobs.push(async (page) => ({ backend, tier, name, tick, ...(await hold(page, `at=${at(tick)}&tier=${tier}${flag}`, `tree-${name}-${backend}-${tier}`)) }))
    values.treeshots = []
    for (const one of await spread(jobs)) {
      values.treeshots.push({ backend: one.backend, tier: one.tier, name: one.name, tick: one.read.tick, share: piloted.rope[one.tick], plain: one.read.plain })
      row(`the tree with its rope ${one.name === 'whole' ? 'whole' : one.name === 'worn' ? 'part worn' : 'on the last tick before it breaks'}, tick ${one.tick}, at the ${one.tier} tier`, one.backend, `the share of the rope left ${round(piloted.rope[one.tick], 3)}, ${Math.round(piloted.rope[one.tick] * ropeWhole)} of ${ropeWhole}; saved as tree-${one.name}-${one.backend}-${one.tier}.png; data-plain of the look's ${JSON.stringify(ofLook(one.read.plain))}; ${one.trouble.length} lines of trouble`, one.read.tick === one.tick && ofLook(one.read.plain).length === 0 && one.trouble.length === 0)
    }
  }

  // ───── The governor ─────

  if (parts.has('step')) {
    await quiet()
    // With a load forced and no tier named, the governor steps down in play, in this look
    values.step = []
    for (const [backend, flag] of backends) {
      const page = tabs[0]
      await page.goto(address(`load=26&at=30${flag}`), settled, 300000)
      const read = await page.attributes()
      const changes = await page.evaluate('window.kept.changes')
      const tiers = changes.filter(([, name]) => name === 'data-tier').map(([when, , value]) => `${value} at ${round(when / 1000, 2)} s`)
      const stepped = ['mid', 'phone'].map((tier) => changes.some(([, name, value]) => name === 'data-tier' && value === tier))
      values.step.push({ backend, tiers, plain: read.plain, held: read.tier })
      row('?load=26 and no ?tier=: the governor steps down in play', backend, `data-tier ${tiers.join(', ')}; held at 30 seconds at ${read.tier}; data-plain of the look's there ${JSON.stringify(ofLook(read.plain))}; ${page.log.filter(loud).length} lines of trouble`, stepped.every(Boolean) && read.tier === 'phone' && ofLook(read.plain).length === 0)
    }
  }

  // ───── The heap ─────

  if (parts.has('heap')) {
    await quiet()
    // At the phone tier, held at three seconds, three seconds after a collection: the heap with the tile left
    // out, so with no bake, and with the tile baked; and by a snapshot what then holds a buffer of a megabyte or
    // more
    const page = tabs[0]
    values.heap = []
    for (const [backend, flag] of backends) {
      const used = []
      for (const alone of ['&without=tiles.ridges', '']) {
        await page.goto(address(`at=3&tier=phone${flag}${alone}`), settled, 120000)
        await page.call('HeapProfiler.enable')
        await page.call('HeapProfiler.collectGarbage')
        await sleep(3000)
        used.push(await page.evaluate('performance.memory.usedJSHeapSize'))
      }
      const held = await heldBuffers(address(`at=3&tier=phone${flag}`))
      values.heap.push({ backend, used, held })
      row('the heap at the phone tier, three seconds after a collection, before and after the bake', backend, `usedJSHeapSize ${round(used[0] / 1e6, 2)} MB with the tile left out and nothing baked, ${round(used[1] / 1e6, 2)} MB with the ridges baked; ${held.length === 0 ? 'no buffer of a megabyte or more is held' : `${held.length} buffers of a megabyte or more are held, the largest ${held.slice(0, 3).map((one) => `${round(one.size / 2 ** 20, 2)} MiB, ${one.path.replace(/\s+/g, ' ').slice(0, 120)}`).join('; ')}; of them ${held.filter((one) => one.size >= 15 * 2 ** 20).length} as large as a baked loop's 16 MiB`}`, null)
    }
  }

  if (parts.has('profile')) {
    await quiet()
    // Thirty seconds of the pilot's run, begun a second after it first moves, a sample each 1,024 bytes with what
    // was collected kept: the bytes a tick under src, by layer, and the functions that made most of them
    values.profile = []
    const layer = (url) => (url.startsWith('/src/games/spacetime/space/greenwood/look/') ? 'the look' : url.startsWith('/src/core/rules/') ? 'rules' : url.startsWith('/src/core/render/') ? 'render' : 'other src')
    for (const [backend, flag] of backends) {
      const page = await tab()
      await page.goto(address(`tier=full${flag}`), `${stage}?.dataset.screen === "playing"`, 60000)
      await page.until('window.kept.changes.some(([, name, value]) => name === "mark" && value !== "0%")', 30000)
      await sleep(1000)
      const seconds = 30
      const samples = await page.heap(seconds)
      // Then every allocation of the next eight seconds, so that a sample's size is the size of what was made
      const every = await page.heap(8, 1)
      await page.close()
      const ticks = seconds * 60
      const under = samples.filter((one) => one.url.startsWith('/src/'))
      const sums = {}
      const byFunction = new Map()
      for (const one of under) {
        sums[layer(one.url)] = (sums[layer(one.url)] ?? 0) + one.size
        const key = `${one.name} ${one.url.replace(/^\/src\//, '')}:${one.line}`
        byFunction.set(key, (byFunction.get(key) ?? 0) + one.size)
      }
      const top = [...byFunction.entries()].sort((a, b) => b[1] - a[1])
      const perTick = Object.fromEntries(Object.entries(sums).map(([where, bytes]) => [where, round(bytes / ticks, 1)]))
      // The look's own functions over the thirty seconds; and over the eight, what each made by its size: a
      // number the engine boxed is twelve bytes, or sixteen, and anything larger is something a function of the
      // look made
      const own = under.filter((one) => layer(one.url) === 'the look')
      const ownBy = new Map()
      for (const one of own) ownBy.set(one.name, (ownBy.get(one.name) ?? 0) + one.size)
      const made = every.filter((one) => one.url.startsWith('/src/') && layer(one.url) === 'the look')
      const larger = made.filter((one) => one.size > 16)
      const largerBy = new Map()
      for (const one of larger) largerBy.set(`${one.name} of ${one.size} bytes`, (largerBy.get(`${one.name} of ${one.size} bytes`) ?? 0) + 1)
      values.profile.push({ backend, ticks, perTick, top, own: [...ownBy.entries()], larger: [...largerBy.entries()] })
      row(`the heap's profile over thirty seconds of a pilot's run in this look, begun a second after it moved`, backend, `${samples.length} samples, ${under.length} of them in a function under src; bytes a tick by layer ${JSON.stringify(perTick)}; most by function: ${top.slice(0, 8).map(([name, size]) => `${name} ${round(size / ticks, 1)}`).join('; ') || 'none'}; the look's own functions, bytes a tick: ${[...ownBy.entries()].sort((a, b) => b[1] - a[1]).map(([name, size]) => `${name} ${round(size / ticks, 1)}`).join(', ') || 'none'}; over the eight seconds after, every allocation taken, the look's functions made ${made.length} things, ${made.length - larger.length} of a boxed number's size and ${larger.length} larger${larger.length ? `: ${[...largerBy.entries()].map(([name, count]) => `${count} in ${name}`).join(', ')}; fewer than one in ten ticks is taken as made once and not a frame's garbage` : ''}`, larger.length < 48 ? null : false)
    }
  }

  // ───── Frame times ─────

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
      await page.throttle(1)
      const busy = values.timing.find((one) => one.backend === backend && one.tier === 'phone').busy
      const mean = Math.max(throttled.frameMs[0], 4 * (busy[0] - 8))
      const met = mean < 16.7 && throttled.frameMs[1] < 33
      values.timing.push({ backend, tier: 'stand-in', throttled: throttled.frameMs, step: throttled.stepMs, met })
      row("the phone stand-in over a pilot's run", backend, `throttled 4 times: the frame's mean ${throttled.frameMs[0]} ms and worst ${throttled.frameMs[1]} ms; four times the busy plain mean ${round(4 * (busy[0] - 8), 3)} ms; so the mean ${round(mean, 3)} ms against 16.7, the worst ${throttled.frameMs[1]} ms against 33: ${met ? 'met' : 'missed'}`, met ? true : null)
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
          const read = [first, again ?? first].every((take) => take.tier === 'phone' && take.backend === backend && take.look === 'greenwood')
          // Plain, the retry is held to the second. Throttled it is the phone's stand-in, whose miss is reported
          return inTime(first, again) ? read : rate === 1 || !read ? false : null
        })())
      }
    }
  }

  // ───── The bands ─────

  if (parts.has('bands')) {
    await quiet()
    // At the hold where the horde stands nearest and at one with the whole horde standing, at the full tier: the
    // frame's mean and worst over the run to the hold with the bands on and with ?bands=off, busy with ?load=8 and
    // with the CPU throttled four times, and beside them what each draws: the instances by band, and the
    // triangles of the three crowds, counted from those instances and from each form's own shape as the look's
    // skins make it, a far one being a card of two. Which of the bodies' skins stands in which band is worked
    // out here from the rules, and its sums are held against the page's
    values.bands = []
    const page = tabs[0]
    const look = (await import('../src/games/spacetime/space/greenwood/look/look.ts')).default
    const standIn = { palette: look.palette, level: greenwood, nodes: { heading: 1 } }
    const trianglesOf = (skin, band) => {
      const made = (skin[band] ?? skin.near)(standIn)
      const count = (made.geometry.index ? made.geometry.index.count : made.geometry.attributes.position.count) / 3
      made.geometry.dispose()
      made.material.dispose()
      return count
    }
    const card = 2
    const formOf = (skin) => ({ near: trianglesOf(skin, 'near'), middle: trianglesOf(skin, 'middle') })
    const shape = { units: formOf(look.skins.units), shots: formOf(look.skins.shots), bodies: Object.fromEntries(Object.entries(look.skins.bodies).map(([cast, skin]) => [cast, formOf(skin)])) }
    values.shape = shape
    const crowdTriangles = (instances, tick, on) => {
      const of = (form, [near, middle, far]) => (on ? near * form.near + middle * form.middle + far * card : (near + middle + far) * form.near)
      let sum = of(shape.units, instances.units) + of(shape.shots, instances.shots)
      for (const [cast, bands] of Object.entries(piloted.banded[tick])) sum += of(shape.bodies[cast], bands)
      return sum
    }
    const rulesBodies = (tick) => [0, 1, 2].map((band) => Object.values(piloted.banded[tick]).reduce((sum, bands) => sum + bands[band], 0))
    for (const [backend, flag] of backends) {
      for (const [name, tick] of [
        ['the horde nearest', moments.hordeNearest],
        ['the whole horde standing', moments.hordeWhole],
      ]) {
        const found = {}
        for (const bands of ['on', 'off']) {
          for (const mode of ['busy', 'throttled']) {
            if (mode === 'throttled') await page.throttle(4)
            await page.goto(address(`at=${at(tick)}&tier=full${flag}${bands === 'off' ? '&bands=off' : ''}${mode === 'busy' ? '&load=8' : ''}`), settled, 400000)
            await page.throttle(1)
            await sleep(400)
            const read = await page.attributes()
            found[`${bands}-${mode}`] = { frame: read.frameMs, step: read.stepMs, instances: read.instances, draws: read.draws, triangles: crowdTriangles(read.instances, tick, bands === 'on'), tier: read.tier, horde: piloted.horde[tick] }
          }
        }
        values.bands.push({ backend, name, tick, found })
        const said = (bands) => `${bands === 'on' ? 'bands on' : '?bands=off'}: busy plain, the frame's mean less the burn ${round(found[`${bands}-busy`].frame[0] - 8, 3)} ms and worst ${found[`${bands}-busy`].frame[1]} ms with it; throttled, mean ${found[`${bands}-throttled`].frame[0]} ms and worst ${found[`${bands}-throttled`].frame[1]} ms; instances by band ${JSON.stringify(found[`${bands}-busy`].instances)}, the three crowds ${found[`${bands}-busy`].triangles} triangles, in ${found[`${bands}-busy`].draws[0]} draws`
        row(`the bands at the hold with ${name}, tick ${tick}, ${piloted.horde[tick]} of the horde standing`, backend, `${said('on')}; ${said('off')}; the bands save ${found['off-busy'].triangles - found['on-busy'].triangles} triangles a frame; a form's triangles ${JSON.stringify(shape)}, a card ${card}; the bodies by band here from the rules ${JSON.stringify(rulesBodies(tick))}, by cast ${JSON.stringify(piloted.banded[tick])}; data-tier ${found['on-busy'].tier}`, found['on-busy'].instances.bodies.join() === rulesBodies(tick).join() ? null : false)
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
