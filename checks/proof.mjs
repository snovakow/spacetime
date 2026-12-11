// The checks of the core's proof look, which the core's own small game is drawn in. Each prints a row of one
// table, which is saved beside the screenshots, under checks/shots/proof/.
//
//   node --experimental-strip-types checks/proof.mjs [base] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The parts
// are measure, kit, uploads, backends, sight, without, variants, motion, cycle, lose, bytes, stars, take, flash,
// bake, step, heap, weights and timing, all of them unless some are named. bake, step, heap and timing time the
// page or read its heap, so they are run while nothing else is at work.
//
// measure reads data-seam and data-loop with ?measure for every variant, live at the full tier and baked at the
// phone tier, on both backends, the pair a variant lays and each of its tiles alone with the other named in
// ?without=. kit measures the same tiles in the page by the canvas kit's own functions, at the sizes they are
// laid at, and the swirl at its own fade on both kinds of canvas, with a baked frame against the live tile drawn
// for its tick. uploads counts the browser's own calls that send a canvas or a picture's bytes to the GPU, at two
// holds 120 ticks apart.
import { mkdirSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { fixtureGame } from '../src/core/game/fixture.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['measure', 'kit', 'uploads', 'backends', 'sight', 'without', 'variants', 'motion', 'cycle', 'lose', 'bytes', 'stars', 'take', 'flash', 'bake', 'step', 'heap', 'weights', 'timing']
for (const part of given) {
  if (all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}`)
  exit(2)
}
const parts = new Set(given.length > 0 ? given : all)
const shots = fileURLToPath(new URL('./shots/proof/', import.meta.url))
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
const variants = ['night', 'dusk', 'aurora', 'storm']
// The techniques each variant lays, under the sky's name and the floor's
const laid = {
  night: { sky: 'drift (stars)', floor: 'trails (swirl, light)' },
  dusk: { sky: 'layers', floor: 'lattice (light)' },
  aurora: { sky: 'ribbons (light)', floor: 'lights (discs)' },
  storm: { sky: 'arcs', floor: 'links (net)' },
}
// What the look gives by name. The parts, the skins drawn under the fixture, the two tiles, the grade
const gives = ['backdrop', 'light', 'ground', 'scenery', 'air', 'finale', 'skins.units', 'skins.pickups', 'skins.gates', 'skins.labels', 'skins.sparks.gate', 'skins.sparks.pickup', 'tiles.sky', 'tiles.floor', 'pipeline.grade']

// Two pictures against a floor, as every file here reads them
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const differs = (floor, across) => floor.mean <= 1 && (across.mean > floor.mean + 4 || across.share > floor.share + 0.01)
const told = (found, edge = false) => `mean ${round(found.mean)}, share ${round(found.share, 5)}${edge ? `, edge-aware ${round(found.edge, 5)}` : ''}`
const larger = (one, two) => ({ mean: Math.max(one.mean, two.mean), share: Math.max(one.share, two.share), edge: Math.max(one.edge, two.edge) })
const loud = (line) => /^(exception|log error|error|warning)/.test(line) && !line.includes('THREE.Clock') && !/favicon|status of 404/.test(line)

// ───── The run, here as the page plays it ─────

const level = fixtureGame.journeys[0].levels[0]
function played({ pilot = true, mass } = {}) {
  const run = createRun(level, { ...startOf(fixtureGame, level, emptyProgress), seed: 1, pilot, ...(mass ? { mass } : {}) })
  const cues = []
  let read = 0
  while (!run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    read = run.cues.read(read, (kind, s, x, amount, tick) => cues.push({ kind, tick, amount }))
  }
  return { run, cues }
}
const piloted = played()
const firstOf = (kind) => piloted.cues.find((cue) => cue.kind === kind)?.tick
// The moments the pictures are taken at: the run well under way, with pickups, gates and their labels in view;
// just after the first gate gained, with its spark; at the start with critical mass, the finale up
const moments = {
  main: 480,
  gate: firstOf('gate') + 6,
  pickup: piloted.cues.filter((cue) => cue.kind === 'pickup')[4].tick + 4,
  // A falling star of the night sky's tile crosses the sliver of sky the rig sees
  star: 600,
}
// A held tick as the address names it: a hundredth of a tick past it
const at = (tick) => round((tick + 0.01) / 60, 5)

// ───── The page ─────

// What every tab records from its start: the presses, each change of some of the read-out with the time it came,
// each frame's time and its work, the long tasks, and each call that sends a canvas or a picture's bytes to the GPU
const watcher = `
  window.kept = { presses: [], changes: [], uploads: { canvas: 0, data: 0 }, long: [], builds: [] }
  if (globalThis.GPUDevice) for (const name of ['createRenderPipeline', 'createRenderPipelineAsync']) { const own = GPUDevice.prototype[name]; GPUDevice.prototype[name] = function (...rest) { window.kept.builds.push(performance.now()); return own.apply(this, rest) } }
  { const own = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (...rest) { window.kept.builds.push(performance.now()); return own.apply(this, rest) } }
  for (const press of ['pointerdown', 'keydown']) window.addEventListener(press, () => window.kept.presses.push(performance.now()), true)
  window.spans = new Float64Array(3 * 65536)
  window.spanCount = 0
  const ask = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (callback) => ask((now) => {
    const begun = performance.now()
    callback(now)
    if (window.spanCount < 65536) { window.spans[3 * window.spanCount] = now; window.spans[3 * window.spanCount + 1] = begun; window.spans[3 * window.spanCount + 2] = performance.now() - begun; window.spanCount++ }
  })
  const watched = new Set(['data-screen', 'data-look', 'data-tier', 'data-lost-tick', 'data-resumed-tick', 'data-backend', 'data-result'])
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
    GPUQueue.prototype.writeTexture = function (...rest) { window.kept.uploads.data++; return write.apply(this, rest) }
  }
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const own = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...rest) { if (rest.some(picture)) window.kept.uploads.canvas++; return own.apply(this, rest) }
  }
  for (const name of ['texImage3D', 'texSubImage3D']) {
    const own = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...rest) { window.kept.uploads.data++; return own.apply(this, rest) }
  }
`
const stage = 'document.querySelector("#stage")'
const settled = `${stage}?.dataset.held === "true" || ${stage}?.dataset.result`
const address = (query) => `${base}?fixture&pilot&seed=1&${query}`

let chrome = await launch({ port: 9351 })
async function tab() {
  const page = await chrome.page()
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: watcher })
  return page
}
const tabs = []
for (let made = 0; made < 4; made++) tabs.push(await tab())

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
// The page's DOM over the canvas, the count, the bars and the pause button, hidden, so that a picture is the
// canvas's alone
const canvasAlone = 'document.head.append(Object.assign(document.createElement("style"), { textContent: "body *:not(canvas):not(:has(canvas)) { visibility: hidden !important }" }))'
async function hold(page, query, name, timeout = 120000, canvasOnly = false) {
  await page.goto(address(query), settled, timeout)
  if (canvasOnly) await page.evaluate(canvasAlone)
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
// A heap snapshot of the tab at an address, over a connection of its own to that tab, since the driver keeps
// its messages to itself: each buffer's store of a megabyte or more, with the chain of what holds it, the
// nearest first, as far as six steps out
let port = 9351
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
// Two loads of one held moment, and their difference: a floor
async function floorOf(query, name) {
  const [one, two] = await spread([(page) => hold(page, query, `${name}-a`), (page) => hold(page, query, `${name}-b`)])
  return { one, two, floor: await chrome.compare(one.picture, two.picture) }
}

try {
  // ───── The seams and loops, as the stage measures them ─────

  if (parts.has('measure')) {
    const jobs = []
    for (const variant of variants)
      for (const tier of ['full', 'phone'])
        for (const [backend, flag] of backends)
          for (const alone of ['', 'tiles.floor', 'tiles.sky'])
            jobs.push(async (page) => {
              const found = await hold(page, `at=3&measure&tier=${tier}&variant=${variant}${flag}${alone ? `&without=${alone}` : ''}`, null)
              return { variant, tier, backend, alone, ...found }
            })
    const found = await spread(jobs)
    values.measure = found.map(({ variant, tier, backend, alone, read, trouble }) => ({ variant, tier, backend, alone, seam: read.seam, loop: read.loop, plain: read.plain, tierRead: read.tier, backendRead: read.backend, trouble }))
    const within = (one) => one.read.seam >= 0 && one.read.seam <= 1 && one.read.loop === 0
    for (const variant of variants) {
      for (const tier of ['full', 'phone']) {
        for (const [backend] of backends) {
          const of = (alone) => found.find((one) => one.variant === variant && one.tier === tier && one.backend === backend && one.alone === alone)
          const pair = of('')
          const sky = of('tiles.floor')
          const floor = of('tiles.sky')
          const readBack = [pair, sky, floor].every((one) => one.read.tier === tier && one.read.backend === backend && one.read.variant === variant && one.read.look === 'proof')
          const tilesPlain = pair.read.plain.filter((name) => name.startsWith('tiles.'))
          row(
            `${variant}: data-seam and data-loop with ?measure, ${tier === 'full' ? 'live at the full tier' : 'baked at the phone tier'}`,
            backend,
            `the pair ${round(pair.read.seam, 4)} and ${pair.read.loop}; the sky, ${laid[variant].sky}, alone ${round(sky.read.seam, 4)} and ${sky.read.loop}; the floor, ${laid[variant].floor}, alone ${round(floor.read.seam, 4)} and ${floor.read.loop}${tier === 'phone' ? ' (alone, the floor is baked at the first size, 256; in the pair at 128)' : ''}; tiles drawn plain in the pair ${JSON.stringify(tilesPlain)}; read back ${readBack}; ${[pair, sky, floor].reduce((sum, one) => sum + one.trouble.length, 0)} lines of trouble`,
            readBack && tilesPlain.length === 0 && [pair, sky, floor].every(within) && [pair, sky, floor].every((one) => one.trouble.length === 0),
          )
        }
      }
    }
  }

  // ───── The same tiles measured in the page by the kit's own functions ─────

  if (parts.has('kit') || parts.has('uploads')) {
    const page = tabs[0]
    await page.goto(`${base}?fixture&level=fixture`, `${stage}?.dataset.screen`)
    if (parts.has('kit')) {
      // Every tile of every variant: baked at the size it is laid at, the sky at 256 and the floor at 128, on a
      // canvas kept off the GPU, as the stage bakes; and live at 1,024 and 512 on the GPU's canvas, as the stage
      // measures a live one, its first frame against the frame a whole loop of steps later
      const measured = await page.evaluate(`(async () => {
        const look = (await import('/src/core/render/looks/proof.ts')).default
        const { paletteOf } = await import('/src/core/render/looks/plain.ts')
        const { bake, columnSize } = await import('/src/core/canvas/bake.ts')
        const { drawTile } = await import('/src/core/canvas/tile.ts')
        const { seam, difference } = await import('/src/core/canvas/measure.ts')
        const { loadStars } = await import('/src/core/canvas/stamp.ts')
        await loadStars()
        const canvas = (size, readOften) => { const one = new OffscreenCanvas(size, size); return { one, context: one.getContext('2d', { willReadFrequently: readOften }) } }
        const out = []
        for (const variant of look.variants) {
          const palette = paletteOf(look, variant.id)
          for (const [name, size] of [['sky', 256], ['floor', 128]]) {
            const spec = variant.tiles[name]
            const { one, context } = canvas(size, true)
            const column = new OffscreenCanvas(columnSize(size).width, columnSize(size).height).getContext('2d', { willReadFrequently: true })
            const begun = performance.now()
            const baked = bake(spec, context, one, column, size, palette)
            const took = performance.now() - begun
            const live = {}
            for (const across of [1024, 512]) {
              const { context: drawn } = canvas(across, false)
              const tile = drawTile(spec, drawn, across, palette)
              tile.to(0)
              const first = drawn.getImageData(0, 0, across, across).data
              tile.to(tile.loop / 2)
              tile.to(tile.loop)
              live[across] = { seam: seam(first, across), loop: difference(first, drawn.getImageData(0, 0, across, across).data) }
            }
            out.push({ variant: variant.id, name, size, light: spec.light === true, still: spec.still ?? null, seam: baked.seam, loop: baked.loopDifference, wrap: baked.wrap, took, live })
          }
        }
        return out
      })()`)
      values.kit = measured
      for (const one of measured) {
        const technique = laid[one.variant][one.name]
        row(
          `${technique}: the kit's own measures, as laid in ${one.variant}`,
          'canvas',
          `baked at ${one.size} off the GPU: seam ${round(one.seam, 4)}, loop ${one.loop}, wrap ${round(one.wrap, 4)}, in ${round(one.took, 1)} ms; live on the GPU's canvas at 1,024: seam ${round(one.live[1024].seam, 4)}, loop ${one.live[1024].loop}; at 512: seam ${round(one.live[512].seam, 4)}, loop ${one.live[512].loop}${one.light ? '; drawn as light' : ''}${one.still !== null ? `; held at tick ${one.still} where motion is stilled` : ''}`,
          one.seam >= 0 && one.seam <= 1 && one.loop === 0 && one.wrap <= 1 && [1024, 512].every((size) => one.live[size].seam <= 1 && one.live[size].loop === 0),
        )
      }

      // The swirl at its own fade, which the release 0.4.1 set: its seam, its loop and how its last frame runs into
      // its first, on both kinds of canvas, at the sizes a tier draws it at
      const swirl = await page.evaluate(`(async () => {
        const look = (await import('/src/core/render/looks/proof.ts')).default
        const { paletteOf } = await import('/src/core/render/looks/plain.ts')
        const { bake, columnSize } = await import('/src/core/canvas/bake.ts')
        const { drawTile } = await import('/src/core/canvas/tile.ts')
        const { seam, difference, wrap } = await import('/src/core/canvas/measure.ts')
        const { frames, frameTicks } = await import('/src/core/canvas/loop.ts')
        const trails = await import('/src/core/canvas/effects/trails.ts')
        const palette = paletteOf(look, 'night')
        const bare = look.variants[0].tiles.floor
        const grounded = trails.tile({ kind: 'swirl', colours: ['#6fd3ff', '#b08bff', '#ffffff'], seed: 2, under: 'ground' })
        const out = { kinds: [], pairs: [] }
        // Each kind of canvas at each size: a loop's frames drawn on it, every frameTicks, then the first frame a
        // loop on, so that its seam, its loop and its wrap are read as a bake reads them
        for (const readOften of [false, true]) {
          for (const size of [128, 256, 512, 1024]) {
            const one = new OffscreenCanvas(size, size)
            const context = one.getContext('2d', { willReadFrequently: readOften })
            const tile = drawTile(bare, context, size, palette)
            const every = frameTicks(tile.loop)
            const length = size * size * 4
            const data = new Uint8Array(length * frames)
            let first = null
            for (let frame = 0; frame < frames; frame++) {
              tile.to(frame * every)
              const pixels = context.getImageData(0, 0, size, size).data
              data.set(pixels, frame * length)
              if (frame === 0) first = new Uint8Array(pixels)
            }
            tile.to(tile.loop)
            out.kinds.push({ canvas: readOften ? 'off the GPU' : 'on the GPU', size, seam: seam(first, size), loop: difference(first, context.getImageData(0, 0, size, size).data), wrap: wrap(data, size, frames) })
          }
        }
        // A baked frame at 256 against the live tile drawn for its tick on the GPU's canvas, as two pictures,
        // with no ground and with one, at four frames of the loop
        const png = async (one) => { const blob = await one.convertToBlob({ type: 'image/png' }); const bytes = new Uint8Array(await blob.arrayBuffer()); let text = ''; for (let at = 0; at < bytes.length; at += 32768) text += String.fromCharCode(...bytes.subarray(at, at + 32768)); return btoa(text) }
        for (const [form, spec] of [['no ground', bare], ['a ground', grounded]]) {
          const size = 256
          const one = new OffscreenCanvas(size, size)
          const context = one.getContext('2d', { willReadFrequently: true })
          const column = new OffscreenCanvas(columnSize(size).width, columnSize(size).height).getContext('2d', { willReadFrequently: true })
          const baked = bake(spec, context, one, column, size, palette)
          const live = new OffscreenCanvas(size, size)
          const drawn = live.getContext('2d')
          const tile = drawTile(spec, drawn, size, palette)
          for (const frame of [0, 16, 32, 48]) {
            tile.to(frame * frameTicks(baked.loop))
            const picture = new OffscreenCanvas(size, size)
            const image = new ImageData(new Uint8ClampedArray(baked.data.subarray(frame * size * size * 4, (frame + 1) * size * size * 4)), size, size)
            picture.getContext('2d').putImageData(image, 0, 0)
            const copy = new OffscreenCanvas(size, size)
            copy.getContext('2d').putImageData(drawn.getImageData(0, 0, size, size), 0, 0)
            out.pairs.push({ form, frame, baked: await png(picture), live: await png(copy) })
          }
        }
        // Over 120 ticks, how many steps change the tile's picture: each a send to the GPU in the stage
        for (const [name, spec] of [['the swirl', bare], ['a still tile', { ...bare, moves: false }]]) {
          const context = new OffscreenCanvas(256, 256).getContext('2d')
          const tile = drawTile(spec, context, 256, palette)
          tile.to(600)
          let changed = 0
          for (let tick = 601; tick <= 720; tick++) if (tile.to(tick)) changed++
          out[name] = changed
        }
        return out
      })()`)
      values.swirl = { kinds: swirl.kinds, steps: { swirl: swirl['the swirl'], still: swirl['a still tile'] } }
      for (const one of swirl.kinds)
        row(`the swirl at its own fade, on ${one.canvas === 'off the GPU' ? 'the canvas kept off the GPU' : "the GPU's canvas"} at ${one.size}`, 'canvas', `seam ${round(one.seam, 4)}, loop ${one.loop}, wrap ${round(one.wrap, 4)}`, one.seam <= 1 && one.loop === 0 && one.wrap <= 1)
      row('the swirl over 120 ticks, from tick 600: the steps that change its picture', 'canvas', `${swirl['the swirl']} of the swirl's, and ${swirl['a still tile']} of the same tile still, drawn already`, swirl['the swirl'] === 60 && swirl['a still tile'] === 0)
      values.swirlPairs = []
      for (const form of ['no ground', 'a ground']) {
        const pairs = swirl.pairs.filter((one) => one.form === form)
        const found = []
        for (const one of pairs) found.push({ frame: one.frame, ...(await chrome.compare(one.baked, one.live)) })
        values.swirlPairs.push({ form, found })
        writeFileSync(`${shots}swirl-baked-${form.replace(' ', '-')}.png`, Buffer.from(pairs[2].baked, 'base64'))
        writeFileSync(`${shots}swirl-live-${form.replace(' ', '-')}.png`, Buffer.from(pairs[2].live, 'base64'))
        row(`a baked frame of the swirl at 256 against the live tile for its tick on the GPU's canvas, ${form}`, 'canvas', found.map((one) => `frame ${one.frame}: ${told(one)}`).join('; '), null)
      }
    }
    if (parts.has('uploads')) {
      // What the stage sends to the GPU over 120 ticks of a held run at the full tier, read as the difference of
      // two loads held 120 ticks apart: every tile live, each of the two moving ones stepping on alternate ticks
      const found = []
      for (const [backend, flag] of backends) {
        for (const variant of ['night', 'storm']) {
          const [one, two] = await spread([
            async (tabAt) => ({ ...(await hold(tabAt, `at=${at(600)}&tier=full&variant=${variant}${flag}`, null)), uploads: await tabAt.evaluate('window.kept.uploads') }),
            async (tabAt) => ({ ...(await hold(tabAt, `at=${at(720)}&tier=full&variant=${variant}${flag}`, null)), uploads: await tabAt.evaluate('window.kept.uploads') }),
          ])
          found.push({ backend, variant, one: one.uploads, two: two.uploads })
          row(`${variant}: canvases sent to the GPU over 120 ticks, by the browser's own calls`, backend, `${two.uploads.canvas - one.uploads.canvas} from tick 600 to tick 720 (${one.uploads.canvas} and ${two.uploads.canvas} in all), and ${two.uploads.data - one.uploads.data} sends of a picture's bytes`, null)
        }
      }
      values.uploads = found
    }
  }

  // ───── The two backends ─────

  if (parts.has('backends')) {
    values.backends = []
    for (const tier of ['full', 'phone']) {
      for (const variant of variants) {
        const query = `at=${at(moments.main)}&tier=${tier}&variant=${variant}`
        const gpu = await floorOf(query, `backends-${tier}-${variant}-webgpu`)
        const gl = await floorOf(`${query}&webgl`, `backends-${tier}-${variant}-webgl`)
        const floor = larger(gpu.floor, gl.floor)
        const across = await chrome.compare(gpu.one.picture, gl.one.picture)
        values.backends.push({ tier, variant, floors: [gpu.floor, gl.floor], across })
        const readBack = gpu.one.read.backend === 'webgpu' && gl.one.read.backend === 'webgl' && gpu.one.read.tier === tier && gl.one.read.tier === tier
        row(`${variant} at the ${tier} tier: the picture on WebGL 2 against WebGPU`, 'both', `held at tick ${gpu.one.read.tick}: floors ${told(gpu.floor, true)} and ${told(gl.floor, true)}; across ${told(across, true)}; read back ${readBack}`, readBack && same(floor, across, true))
      }
    }
  }

  // ───── Sight ─────

  if (parts.has('sight')) {
    values.sight = []
    const jobs = []
    // The reading holds that whatever stands above the row where sight ends on the strip stands past sight, so it
    // is read where nothing within sight stands up from the strip but the mass: at tick 924, the mass's centre at
    // 154 along, in the stretch with no pickups, between two lanterns 22 apart, each some 13 from it, and the
    // gates 34 behind and 46 ahead, with sight 8, for every variant at both tiers. At tick 480, where a
    // lantern three behind the centre hangs 4.5 over the verge and the spire's lamp ten behind stands 15.5 high,
    // sight 12 and 30 are read and reported, and 30 again with the air left out
    for (const [backend, flag] of backends) {
      for (const tier of ['full', 'phone']) for (const variant of variants) jobs.push(async (page) => ({ backend, tier, variant, length: 8, tick: 924, alone: '', ...(await hold(page, `at=${at(924)}&sight=8&tier=${tier}&variant=${variant}${flag}`, `sight-${backend}-${tier}-${variant}`, 120000, true)) }))
      for (const [length, alone] of [[12, ''], [30, ''], [30, 'air']]) jobs.push(async (page) => ({ backend, tier: 'full', variant: 'night', length, tick: 480, alone, ...(await hold(page, `at=${at(480)}&sight=${length}&tier=full${alone ? `&without=${alone}` : ''}${flag}`, `sight-${length}-${backend}${alone ? '-without-air' : ''}`, 120000, true)) }))
    }
    for (const one of await spread(jobs)) {
      const [length, line] = one.read.sight
      const above = await chrome.rows(one.picture, 0, Math.floor(line))
      values.sight.push({ backend: one.backend, tier: one.tier, variant: one.variant, alone: one.alone, sight: one.read.sight, above })
      const reported = one.tick === 480
      row(`${one.variant} at the ${one.tier} tier, held at tick ${one.tick}, with ?sight=${one.length}${one.alone ? `, ?without=${one.alone}` : ''}: the canvas's rows above where sight ends, the page's DOM hidden`, one.backend, `data-sight ${JSON.stringify(one.read.sight)}; rows 0 to ${Math.floor(line)}: brightest ${above.top}, mean ${round(above.mean, 2)}`, reported ? null : length === one.length && line > 0 && above.top < 16)
    }
  }

  // ───── What the look gives, each left out ─────

  if (parts.has('without')) {
    // Each name at a moment it shows, at the full tier on WebGPU, against the full picture's floor there
    const momentOf = (name) => (name === 'finale' ? `mass=200&at=${at(180)}` : ['skins.sparks.gate', 'skins.gates', 'skins.labels'].includes(name) ? `at=${at(moments.gate)}` : name === 'skins.sparks.pickup' ? `at=${at(moments.pickup)}` : name === 'tiles.sky' ? `at=${at(moments.star)}` : `at=${at(moments.main)}`)
    // The box a small thing is read in, from the full pictures of its moment, 900 by 600; the whole picture
    // for the rest
    const boxes = {
      backdrop: [0, 0, 180, 55],
      'tiles.sky': [0, 0, 180, 55],
      'skins.pickups': [470, 150, 600, 400],
      'skins.gates': [160, 420, 750, 600],
      'skins.labels': [460, 370, 670, 570],
      'skins.sparks.gate': [270, 520, 400, 600],
      'skins.sparks.pickup': [380, 420, 540, 560],
    }
    const places = [...new Set(gives.map(momentOf))]
    const floors = {}
    for (const place of places) floors[place] = await floorOf(`${place}&tier=full`, `full-${place.replace(/[^a-z0-9]/gi, '')}`)
    values.without = { moments, floors: Object.fromEntries(Object.entries(floors).map(([place, one]) => [place, { floor: one.floor, plain: one.one.read.plain }])) }
    for (const place of places) {
      const plain = floors[place].one.read.plain.filter((name) => gives.includes(name))
      row(`with nothing named in ?without=, at ${place}: data-plain names nothing the look gives`, 'webgpu', `data-plain ${JSON.stringify(floors[place].one.read.plain)}; of the look's ${JSON.stringify(plain)}`, plain.length === 0)
    }
    const found = await spread(gives.map((name) => async (page) => ({ name, ...(await hold(page, `${momentOf(name)}&tier=full&without=${name}`, `without-${name}`)) })))
    for (const one of found) {
      const full = floors[momentOf(one.name)]
      const box = boxes[one.name]
      const across = await chrome.compare(full.one.picture, one.picture, box)
      const floor = box ? await chrome.compare(full.one.picture, full.two.picture, box) : full.floor
      values.without[one.name] = { box, across, floor, plain: one.read.plain }
      row(`?without=${one.name}`, 'webgpu', `at ${momentOf(one.name)}${box ? `, in the box ${JSON.stringify(box)}` : ''}: against the full picture ${told(across)}, its floor ${told(floor)}; data-plain names it ${one.read.plain.includes(one.name)}`, differs(floor, across) && one.read.plain.includes(one.name))
    }
  }

  // ───── The variants ─────

  if (parts.has('variants')) {
    const query = `at=${at(moments.main)}&tier=full`
    const first = await floorOf(query, 'variant-default')
    const found = await spread(variants.map((variant) => async (page) => ({ variant, ...(await hold(page, `${query}&variant=${variant}`, `variant-${variant}`)) })))
    values.variants = { default: first.one.read.variant, floor: first.floor }
    row('with no ?variant=, data-variant', 'webgpu', `reads ${JSON.stringify(first.one.read.variant)}, the store holding no variant named; the first is drawn`, null)
    for (const one of found) {
      const across = await chrome.compare(first.one.picture, one.picture)
      const plain = one.read.plain.filter((name) => gives.includes(name))
      values.variants[one.variant] = { across, read: one.read.variant, plain }
      row(`?variant=${one.variant}`, 'webgpu', `data-variant ${JSON.stringify(one.read.variant)}; against the picture with none named ${told(across)}, its floor ${told(first.floor)}; data-plain of the look's ${JSON.stringify(plain)}`, one.read.variant === one.variant && plain.length === 0 && (one.variant === 'night' ? same(first.floor, across) : differs(first.floor, across)))
    }
    // Each later one against the first, named
    const night = found.find((one) => one.variant === 'night')
    for (const later of found.filter((one) => one.variant !== 'night')) {
      const across = await chrome.compare(night.picture, later.picture)
      row(`?variant=${later.variant} against ?variant=night`, 'webgpu', told(across), differs(first.floor, across))
    }
  }

  // ───── Motion, draws and the large piece, by tier ─────

  if (parts.has('motion')) {
    values.motion = []
    const jobs = []
    for (const [backend, flag] of backends) for (const tier of ['phone', 'mid', 'full']) for (const tick of [30, moments.main]) jobs.push(async (page) => ({ backend, tier, tick, ...(await hold(page, `at=${at(tick)}&tier=${tier}${flag}`, null)) }))
    for (const one of await spread(jobs)) {
      const { motion, draws, lod, instances } = one.read
      values.motion.push({ backend: one.backend, tier: one.tier, tick: one.tick, motion, draws, lod, instances: instances.units })
      const nearPiece = one.tick === moments.main
      row(
        `at the ${one.tier} tier, held at tick ${one.tick}: data-motion, data-draws and data-lod`,
        one.backend,
        `data-motion ${JSON.stringify(motion)} with ${instances.units[0]} units near; data-draws ${JSON.stringify(draws)}, no squad, since the fixture lays no bodies; data-lod ${JSON.stringify(lod)}, the spire ${nearPiece ? 'near' : 'far off'}`,
        one.read.tier === one.tier && draws[1] === 0 && (nearPiece ? lod[0] === 1 && lod[1] === 0 : lod[0] === 0 && lod[1] === 1) && (instances.units[0] > 1 && one.tier !== 'phone' ? motion[0] > 0.5 : true),
      )
    }
  }

  // ───── Cycles and a lost device ─────

  if (parts.has('cycle')) {
    values.cycle = {}
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'full']) {
        const [bare, twenty, forty] = await spread(
          [`at=${at(moments.main)}&tier=${tier}&without=scenery&cycle=20`, `at=${at(moments.main)}&tier=${tier}&cycle=20`, `at=${at(moments.main)}&tier=${tier}&cycle=40`].map((query) => async (page) => {
            await page.goto(address(`${query}${flag}`), `${stage}?.dataset.cycle`, 300000)
            return { read: await page.attributes(), trouble: page.log.filter(loud) }
          }),
        )
        // The finale's ring is hidden until critical mass, so it is built ahead with the rest and not again: with
        // the scenery left out and the finale up from the start, the count returns exactly
        await tabs[0].goto(address(`mass=200&at=${at(moments.main)}&tier=${tier}&without=scenery&cycle=20${flag}`), `${stage}?.dataset.cycle`, 300000)
        const up = { read: await tabs[0].attributes(), trouble: tabs[0].log.filter(loud) }
        row(`with ?cycle=20 at the ${tier} tier, the scenery left out and the finale up from the start by ?mass=200`, backend, `data-cycle ${JSON.stringify(up.read.cycle)}; ${up.trouble.length} lines of trouble`, up.read.cycle.cycles === 20 && up.trouble.length === 0 && up.read.cycle.before.join() === up.read.cycle.after.join())
        values.cycle[`${backend}-${tier}`] = { bare: bare.read.cycle, up: up.read.cycle, twenty: twenty.read.cycle, forty: forty.read.cycle }
        const sound = (one, cycles) => one.read.cycle.cycles === cycles && one.read.look === 'proof' && one.read.tier === tier && one.trouble.length === 0
        row(`with ?cycle=20 at the ${tier} tier, the scenery left out`, backend, `data-cycle ${JSON.stringify(bare.read.cycle)}; ${bare.trouble.length} lines of trouble`, null)
        row(
          `with ?cycle=20 and ?cycle=40 at the ${tier} tier, the scenery in`,
          backend,
          `data-cycle ${JSON.stringify(twenty.read.cycle)} and ${JSON.stringify(forty.read.cycle)}: the textures as before, the geometries ${twenty.read.cycle.before[0] - twenty.read.cycle.after[0]} fewer after twenty and ${forty.read.cycle.before[0] - forty.read.cycle.after[0]} fewer after forty`,
          sound(twenty, 20) && sound(forty, 40) && twenty.read.cycle.after.join() === forty.read.cycle.after.join() && twenty.read.cycle.after[1] === twenty.read.cycle.before[1] && twenty.read.cycle.after[0] <= twenty.read.cycle.before[0],
        )
      }
    }
  }

  if (parts.has('lose')) {
    // A pilot's run that loses its device just after the first gate, which asks for a flash: it goes on from the
    // tick it lost on, on WebGL 2, and ends on the count the rules give. How long the remount takes is read from
    // the read-out's changes as the page heard them
    const expected = piloted.run.result
    values.lose = []
    for (const second of [round((firstOf('gate') + 2) / 60, 3), 20]) {
      const page = tabs[0]
      await page.goto(address(`lose=${second}&tier=full`), `${stage}?.dataset.result`, 180000)
      const read = await page.attributes()
      const changes = await page.evaluate('window.kept.changes')
      const lost = changes.find(([, name]) => name === 'data-lost-tick')
      const resumed = changes.find(([, name]) => name === 'data-resumed-tick')
      const backendAfter = changes.filter(([, name]) => name === 'data-backend').at(-1)
      const spans = await page.evaluate('Array.from(window.spans.subarray(0, 3 * window.spanCount))')
      // The longest wait between two frames around the remount
      let gap = 0
      for (let place = 3; place < spans.length; place += 3) if (lost && spans[place] > lost[0] - 500 && spans[place] < lost[0] + 5000) gap = Math.max(gap, spans[place] - spans[place - 3])
      values.lose.push({ second, read: { lost: read.lostTick, resumed: read.resumedTick, result: read.result, flashes: read.flashes, backend: read.backend }, remount: lost && resumed ? resumed[0] - lost[0] : null, gap })
      row(
        `a pilot's run with ?lose=${second}`,
        'webgpu, then webgl',
        `data-lost-tick ${read.lostTick}, data-resumed-tick ${read.resumedTick}; data-result ${JSON.stringify(read.result)} against the rules' count ${expected.count}, ${expected.ticks} ticks; data-backend ${backendAfter?.[2]} after; the remount ${lost && resumed ? round(resumed[0] - lost[0], 1) : '?'} ms from the loss heard to play resumed, the longest wait between frames about it ${round(gap, 1)} ms; data-flashes ${read.flashes}`,
        read.lostTick === read.resumedTick && read.result.count === expected.count && read.result.ticks === expected.ticks,
      )
    }
  }

  // ───── The tiles' bytes at the phone tier ─────

  if (parts.has('bytes')) {
    values.bytes = {}
    const query = `at=${at(moments.main)}&tier=phone`
    for (const [backend, flag] of backends) {
      for (const variant of variants) {
        const [full, noSky, noFloor] = await spread(['', '&without=tiles.sky', '&without=tiles.floor'].map((alone) => (page) => hold(page, `${query}&variant=${variant}${flag}${alone}`, null)))
        const mib = (bytes) => round(bytes / 2 ** 20, 2)
        const skyLess = full.read.textureBytes - noSky.read.textureBytes
        const floorLess = full.read.textureBytes - noFloor.read.textureBytes
        // Arithmetic: a baked loop is 64 frames, four bytes a pixel, with its mip chain a third more
        const loop = (size) => (size * size * 4 * 64 * 4) / 3
        values.bytes[`${backend}-${variant}`] = { full: full.read.textureBytes, noSky: noSky.read.textureBytes, noFloor: noFloor.read.textureBytes, plain: full.read.plain }
        row(
          `${variant}: the tiles' bytes at the phone tier`,
          backend,
          `data-texture-bytes ${mib(full.read.textureBytes)} MiB; less with the sky left out ${mib(skyLess)} MiB, with the floor left out ${mib(floorLess)} MiB (left alone, either is baked at 256, so each difference is the 128 loop's); the two loops by arithmetic, 256 and 128 with mip chains, ${mib(loop(256) + loop(128))} MiB; no tile refused: data-plain ${JSON.stringify(full.read.plain.filter((name) => name.startsWith('tiles.')))}`,
          full.read.tier === 'phone' && full.read.plain.every((name) => !name.startsWith('tiles.')) && Math.abs(floorLess - loop(128)) < 2 ** 16 && Math.abs(skyLess - loop(128)) < 2 ** 16 && loop(256) + loop(128) <= 32 * 2 ** 20,
        )
      }
    }
  }

  // ───── The stars on a first load ─────

  if (parts.has('stars')) {
    // A browser of its own, with an empty cache, so that its first load fetches the three stars afresh. The
    // night variant's sky is drift's stars, baked at the phone tier: its sky is read against a second load, by
    // when the stars are cached, and against the same with the sky's tile left out
    await chrome.close()
    port = 9352
    chrome = await launch({ port })
    tabs.length = 0
    tabs.push(await tab())
    const page = tabs[0]
    const query = `at=${at(moments.main)}&tier=phone&variant=night`
    const sky = [0, 0, 900, 90]
    const first = await hold(page, query, 'stars-first')
    const starsFetched = await page.evaluate('performance.getEntriesByType("resource").filter((one) => /star_/.test(one.name)).map((one) => [one.name.replace(/^.*\\//, ""), Math.round(one.startTime), Math.round(one.responseEnd), one.transferSize])')
    const second = await hold(page, query, 'stars-second')
    const none = await hold(page, `${query}&without=tiles.sky`, 'stars-none')
    const again = await chrome.compare(first.picture, second.picture, sky)
    const without = await chrome.compare(second.picture, none.picture, sky)
    values.stars = { starsFetched, again, without }
    row('the baked stars on a first load with an empty cache, at the phone tier', 'webgpu', `the stars fetched ${JSON.stringify(starsFetched)} (name, began and ended in ms from the page's start, bytes over the wire); the sky's rows against a second load ${told(again)}; the second against the sky's tile left out ${told(without)}`, again.mean <= 1 && again.share <= 0.001 && without.mean > 0)
    for (let made = tabs.length; made < 4; made++) tabs.push(await tab())
  }

  // ───── When the stage takes the look, under the pilot ─────

  if (parts.has('take')) {
    values.take = []
    for (const [backend, flag] of backends) {
      // Held at each of the first ticks, the first at which the look is drawn
      let tick = 0
      let read = null
      for (tick = 0; tick < 12; tick++) {
        await tabs[0].goto(address(`at=${at(tick)}&tier=full${flag}`), settled, 60000)
        read = await tabs[0].attributes()
        if (read.look === 'proof' && read.plain.every((name) => !gives.includes(name))) break
      }
      // A run let go, its frames as the page drew them: the longest of the first second's, and when the look came
      const page = tabs[1]
      await page.goto(address(`at=3&tier=full${flag}`), settled, 60000)
      const changes = await page.evaluate('window.kept.changes')
      const spans = await page.evaluate('Array.from(window.spans.subarray(0, 3 * window.spanCount))')
      const playing = changes.find(([, name, value]) => name === 'data-screen' && value === 'playing')?.[0] ?? 0
      const looked = changes.find(([, name, value]) => name === 'data-look' && value === 'proof')?.[0] ?? 0
      let longest = { took: 0, at: 0 }
      for (let place = 0; place < spans.length; place += 3) if (spans[place] >= playing - 50 && spans[place] < playing + 1500 && spans[place + 2] > longest.took) longest = { took: spans[place + 2], at: spans[place] }
      const builds = (await page.evaluate('window.kept.builds')).map((when) => when - playing)
      const inPlay = builds.filter((when) => when > 0)
      // The run first moves once the progress bar's mark of the mass leaves its start
      await page.until('window.kept.changes.some(([, name, value]) => name === "mark" && value !== "0%")', 10000)
      const moved = (await page.evaluate('window.kept.changes')).find(([, name, value]) => name === 'mark' && value !== '0%')[0] - playing
      values.take.push({ backend, tick, playing, looked, longest, builds: inPlay.map((one) => round(one, 1)) })
      row('under ?fixture with the pilot, when the stage takes the look', backend, `the first hold that draws it is tick ${tick}; data-look read proof ${round(looked - playing, 1)} ms after play began, inside the run's first frames, a tick a frame; pipelines or programs built after play began ${inPlay.length}${inPlay.length ? `, from ${round(inPlay[0], 1)} to ${round(inPlay.at(-1), 1)} ms` : ''}, of ${builds.length} in all; the run first moved ${round(moved, 1)} ms after play began; the longest frame of the first second and a half took ${round(longest.took, 1)} ms, ${round(longest.at - playing, 1)} ms after play began`, null)
    }
  }

  // ───── Flashes ─────

  if (parts.has('flash')) {
    // Over the second about the first gate gained, which asks for a flash, held on every tick: how often the
    // whole picture's mean brightness jumps by more than a tenth of its range from one tick to the next, in the
    // night variant and in the storm variant, whose sky lays arcs that strike; and the same with motion stilled
    values.flash = []
    const from = firstOf('gate') - 20
    for (const variant of ['night', 'storm']) {
      for (const stilled of [false, true]) {
        const ticks = Array.from({ length: 61 }, (_, place) => from + place)
        const found = await spread(ticks.map((tick) => async (page) => ({ tick, ...(await hold(page, `at=${at(tick)}&tier=full&variant=${variant}${stilled ? '&motion=reduce' : ''}`, '')) })))
        const means = []
        for (const one of found) means.push((await chrome.rows(one.picture, 0, 600)).mean)
        const jumps = []
        for (let place = 1; place < means.length; place++) if (Math.abs(means[place] - means[place - 1]) > 25.5) jumps.push(ticks[place])
        const flashes = found.at(-1).read.flashes
        values.flash.push({ variant, stilled, means: means.map((one) => round(one, 2)), jumps, flashes })
        row(`${variant}${stilled ? ' with ?motion=reduce' : ''}: the whole picture's brightness, a hold on every tick from tick ${from} to ${from + 60}`, 'webgpu', `jumps of more than a tenth of its range at ticks ${JSON.stringify(jumps)}; the mean from ${round(Math.min(...means), 1)} to ${round(Math.max(...means), 1)}; data-flashes ${flashes} at the last hold`, stilled ? jumps.length === 0 && flashes === 0 : jumps.length <= 3 && flashes <= 3)
      }
    }
  }

  // ───── The bake, a retry and the step down to the phone tier ─────

  if (parts.has('bake')) {
    values.bake = []
    const page = tabs[0]
    for (const rate of [1, 4]) {
      await page.throttle(rate)
      // The bake of each variant's two loops, timed in the page by the kit's own bake
      await page.goto(`${base}?fixture&level=fixture`, `${stage}?.dataset.screen`)
      const baked = await page.evaluate(`(async () => {
        const look = (await import('/src/core/render/looks/proof.ts')).default
        const { paletteOf } = await import('/src/core/render/looks/plain.ts')
        const { bake, columnSize } = await import('/src/core/canvas/bake.ts')
        await (await import('/src/core/canvas/stamp.ts')).loadStars()
        const out = {}
        for (const variant of look.variants) {
          const times = []
          for (const [name, size] of [['sky', 256], ['floor', 128]]) {
            const one = new OffscreenCanvas(size, size)
            const column = new OffscreenCanvas(columnSize(size).width, columnSize(size).height).getContext('2d', { willReadFrequently: true })
            const begun = performance.now()
            bake(variant.tiles[name], one.getContext('2d', { willReadFrequently: true }), one, column, size, paletteOf(look, variant.id))
            times.push(performance.now() - begun)
          }
          out[variant.id] = times
        }
        return out
      })()`)
      // A run lost on purpose, then Retry: how soon play starts again and the run moves, at the phone tier
      const retries = {}
      for (const variant of variants) {
        await page.goto(`${base}?fixture&pilot=worst&seed=1&tier=phone&variant=${variant}`, `${stage}?.dataset.result`, 120000)
        await page.until('document.querySelector(".result .retry")', 30000)
        const [x, y] = await page.evaluate('(() => { const box = document.querySelector(".result .retry").getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2] })()')
        const before = await page.evaluate('performance.now()')
        await page.press(x, y)
        await page.until('window.kept.changes.some(([at, name, value]) => name === "mark" && at > window.kept.presses.at(-1) && value !== "0%")', 15000)
        const record = await page.evaluate('window.kept')
        const pressed = record.presses.findLast((one) => one >= before) ?? before
        const playing = record.changes.find(([when, name, value]) => when >= pressed && name === 'data-screen' && value === 'playing')?.[0]
        const moving = record.changes.find(([when, name, value]) => when >= pressed && name === 'mark' && value !== '0%')?.[0]
        const long = record.long.filter(([start]) => start >= pressed - 5).map(([start, took]) => [round(start - pressed, 1), round(took, 1)])
        retries[variant] = { playing: playing - pressed, moving: moving - pressed, long }
      }
      values.bake.push({ rate, baked, retries })
      row(`the bake of each variant's two loops, CPU ${rate === 1 ? 'plain' : 'throttled 4 times'}`, 'canvas', Object.entries(baked).map(([variant, [sky, floor]]) => `${variant} ${round(sky, 1)} and ${round(floor, 1)} ms`).join('; '), null)
      // Plain and throttled, the run must move inside a second of a retry's press: the stage keeps the loops it baked
      // across the take, so a retry bakes nothing
      row(`a retry at the phone tier, CPU ${rate === 1 ? 'plain' : 'throttled 4 times'}`, 'webgpu', Object.entries(retries).map(([variant, one]) => `${variant}: play ${round(one.playing, 1)} ms after the press, the run moving ${round(one.moving, 1)} ms after it${one.moving < 1000 ? '' : ', past the second'}, long tasks ${JSON.stringify(one.long)}`).join('; '), Object.values(retries).every((one) => one.moving < 1000))
    }
    await page.throttle(1)
  }

  if (parts.has('step')) {
    // With a load forced and no tier named, the governor steps down to mid and then to the phone tier in play: the
    // frame that takes each step, the first begun once the store holds the tier, its work less the load burnt, with
    // each moving tile in turn left out. The tiles are kept across both steps as they were made, at the full tier
    values.step = []
    for (const alone of ['', 'tiles.sky', 'tiles.floor']) {
      const page = tabs[0]
      await page.goto(address(`load=26&at=30${alone ? `&without=${alone}` : ''}`), settled, 120000)
      const changes = await page.evaluate('window.kept.changes')
      const spans = await page.evaluate('Array.from(window.spans.subarray(0, 3 * window.spanCount))')
      // Three's own animation loop asks for every frame too, with nothing to do in it: the page's frames are those
      // that burnt the load
      const frames = []
      for (let place = 0; place < spans.length; place += 3) if (spans[place + 2] >= 25.5) frames.push({ at: spans[place + 1], took: spans[place + 2] - 26 })
      const longest = frames.reduce((most, one) => (one.took > most.took ? one : most), { took: 0, at: 0 })
      const steps = ['mid', 'phone'].map((tier) => {
        const change = changes.find(([, name, value]) => name === 'data-tier' && value === tier)
        return { tier, frame: (change && frames.find((one) => one.at >= change[0])) ?? null }
      })
      const tiers = changes.filter(([, name]) => name === 'data-tier').map(([when, , value]) => `${value} at ${round(when / 1000, 2)} s`)
      const longestIs = steps.find((one) => one.frame && one.frame.at === longest.at)
      values.step.push({ alone, tiers, steps, longest })
      row(`?load=26 and no ?tier=${alone ? `, ${alone} left out` : ''}: the frames that step down to mid and to the phone tier`, 'webgpu', `the tier ${tiers.join(', ')}; ${steps.map((one) => `the step to ${one.tier} ${one.frame ? `${round(one.frame.took, 1)} ms` : '?'}`).join(', ')}, each its work less the burn; the run's longest ${round(longest.took, 1)} ms at ${round(longest.at / 1000, 2)} s${longestIs ? `, the step to ${longestIs.tier}` : ''}`, null)
    }
  }

  // ───── The heap ─────

  if (parts.has('heap')) {
    // At the phone tier with the look drawn, a couple of seconds after a collection: the heap's size, and by a
    // snapshot what holds each buffer of a megabyte or more, among them any of a baked loop's bytes, 16 MiB for
    // the loop 256 across and 4 MiB for the one 128 across
    const page = tabs[0]
    values.heap = []
    for (const variant of ['night', 'storm']) {
      await page.goto(address(`at=${at(moments.main)}&tier=phone&variant=${variant}`), settled, 120000)
      await page.call('HeapProfiler.enable')
      await page.call('HeapProfiler.collectGarbage')
      await sleep(3000)
      const used = await page.evaluate('performance.memory.usedJSHeapSize')
      const held = await heldBuffers(address(`at=${at(moments.main)}&tier=phone&variant=${variant}`))
      values.heap.push({ variant, used, held })
      row(`${variant} at the phone tier, three seconds after a collection: the heap, and what holds a buffer of a megabyte or more`, 'webgpu', `usedJSHeapSize ${round(used / 1e6, 2)} MB; ${held.length === 0 ? 'no such buffer' : held.map((one) => `${round(one.size / 2 ** 20, 2)} MiB held by ${one.path}`).join('; ')}`, null)
    }
  }

  // ───── The posed skin's weights ─────

  if (parts.has('weights')) {
    const page = tabs[0]
    await page.goto(`${base}?fixture&level=fixture`, `${stage}?.dataset.screen`)
    const most = await page.evaluate('document.createElement("canvas").getContext("webgl2").getParameter(WebGL2RenderingContext.prototype.MAX_TEXTURE_SIZE ?? 3379)')
    const rooms = piloted.run.world.units.capacity
    values.weights = { units: rooms, most }
    row("the height of the units' posed weights texture, a row an instance the mesh can hold", 'webgl', `${rooms} rows at every tier, the units' room, which no tier changes; MAX_TEXTURE_SIZE on WebGL 2 here ${most}; the pickups take no poses`, rooms <= most)
  }

  // ───── Frame times ─────

  if (parts.has('timing')) {
    values.timing = []
    const page = tabs[0]
    for (const [backend, flag] of backends) {
      for (const tier of ['phone', 'mid', 'full']) {
        await page.goto(address(`load=8&tier=${tier}${flag}`), `${stage}?.dataset.result`, 180000)
        const read = await page.attributes()
        values.timing.push({ backend, tier, busy: read.frameMs, step: read.stepMs })
        row(`a pilot's run at the ${tier} tier, busy with ?load=8`, backend, `the frame's mean less the burn ${round(read.frameMs[0] - 8, 3)} ms, worst ${read.frameMs[1]} ms with it; the step ${JSON.stringify(read.stepMs)}`, null)
      }
      await page.throttle(4)
      await page.goto(address(`tier=phone${flag}`), `${stage}?.dataset.result`, 300000)
      const throttled = await page.attributes()
      await page.throttle(1)
      const busy = values.timing.find((one) => one.backend === backend && one.tier === 'phone').busy
      const mean = Math.max(throttled.frameMs[0], 4 * (busy[0] - 8))
      values.timing.push({ backend, tier: 'stand-in', throttled: throttled.frameMs, step: throttled.stepMs })
      row("the phone stand-in over a pilot's run", backend, `throttled 4 times: the frame's mean ${throttled.frameMs[0]} ms and worst ${throttled.frameMs[1]} ms; four times the busy plain mean ${round(4 * (busy[0] - 8), 3)} ms; so the mean ${round(mean, 3)} ms against 16.7, the worst ${throttled.frameMs[1]} ms against 33`, mean < 16.7 && throttled.frameMs[1] < 33)
    }
  }
} finally {
  await chrome.close()
}

const suffix = given.length > 0 ? `-${given.join('-')}` : ''
writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
exit(failed ? 1 : 0)
