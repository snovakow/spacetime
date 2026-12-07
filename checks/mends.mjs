// The checks of four mends: a held tick draws one picture, since the rig follows the mass by the run's ticks; a
// label written in a frame is sent in that frame; a run's first tick waits until what it will draw is built; and
// a phase or a kind makes what it keeps for a world before the first tick. Each prints a row of one table,
// which is saved beside the screenshots.
//
//   node --experimental-strip-types checks/mends.mjs [base] [before] [ticks=...] [part ...]
//
// The base is the address of a server of the page, http://localhost:5300/ unless given. The parts are holds,
// build, first, order, rig, step and make, all of them unless some are named; order, rig, step and make are run
// here in Node and need neither a server nor a browser. With before among the parts the pictures and the values are kept as
// the tree's own before a change, under shots/mends/before/, and a later run without it reads its pictures
// against those. Times are read one tab at a time, and mean nothing while anything else is at work on the
// machine
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { argv } from 'node:process'
import { fileURLToPath } from 'node:url'
import { PerspectiveCamera, Scene } from 'three/webgpu'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { fixtureGame } from '../src/core/game/fixture.ts'
import { createStage } from '../src/core/render/stage.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, load, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const before = given.includes('before')
// The held moments may be given in place of the part's own, as ticks=2460,3165
const onlyTicks = given.find((part) => part.startsWith('ticks='))?.slice(6).split(',').map(Number)
const named = given.filter((part) => part !== 'before' && !part.startsWith('ticks='))
const parts = new Set(named.length > 0 ? named : ['holds', 'build', 'first', 'order', 'rig', 'step', 'make'])
const root = fileURLToPath(new URL('./shots/mends/', import.meta.url))
const shots = `${root}${before ? 'before' : 'after'}/`
mkdirSync(shots, { recursive: true })

const backends = [
  ['webgpu', ''],
  ['webgl', '&webgl'],
]
const rows = []
const values = {}
const row = (check, backend, numbers, pass) => {
  rows.push(`| ${check} | ${backend} | ${numbers} | ${pass === null ? 'reported' : pass === 'unsettled' ? 'unsettled' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

const levelOf = (id) => [...game.journeys, ...fixtureGame.journeys].flatMap((journey) => journey.levels).find((level) => level.id === id)
const gameOf = (id) => (fixtureGame.journeys.some((journey) => journey.levels.some((level) => level.id === id)) ? fixtureGame : game)
// A run as the page starts one: the pilot's, on seed 1, unless the options say otherwise
const runOf = (id, options = {}) => createRun(levelOf(id), { ...startOf(gameOf(id), levelOf(id), emptyProgress), seed: 1, pilot: true, ...options })
const idle = { steer: 0, pace: 0 }
const sum = (list) => list.reduce((total, one) => total + one, 0)
const median = (list) => list.toSorted((a, b) => a - b)[list.length >> 1]
const pilot = 'level=greenwood&pilot&seed=1'
const at = (tick) => `${pilot}&at=${tick / 60}`
const isHeld = 'document.querySelector("#stage")?.dataset.held === "true"'
const hasResult = 'document.querySelector("#stage")?.dataset.result'

// The stage itself, made here in Node with stand-ins for what a page hands it: a renderer that draws nothing, and
// a document that gives the labels a canvas to measure glyphs on. The renderer keeps what a real one would have
// been sent of the labels' glyphs: all of them when they are first drawn, and from then on, at every render, the
// one range their buffer names, which is how three sends a buffer that changes
function nodeStage() {
  const pen = { font: '', textAlign: '', textBaseline: '', fillStyle: '', measureText: (text) => ({ width: text === ' ' ? 16 : 36 }), clearRect() {}, fillText() {}, drawImage() {} }
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) }
  const scene = new Scene()
  const camera = new PerspectiveCamera(50, 1280 / 720, 0.1, 1000)
  const glyphs = { buffer: null, sent: null }
  const find = () => {
    if (!glyphs.buffer) scene.traverse((object) => void (glyphs.buffer ??= object.geometry?.attributes?.labelAt?.data ?? null))
    return glyphs.buffer
  }
  const state = { ready: 0, renders: 0 }
  const renderer = {
    backend: {},
    shadowMap: { enabled: false },
    info: { render: { drawCalls: 0 }, memory: { geometries: 0, textures: 0, texturesSize: 0 } },
    getRenderTarget: () => null,
    setRenderTarget() {},
    getMRT: () => null,
    setMRT() {},
    samples: 0,
    xr: { enabled: false },
    toneMapping: 0,
    outputColorSpace: 'srgb',
    getClearColor: (colour) => colour,
    getClearAlpha: () => 1,
    setClearColor() {},
    getSize: (size) => size.set(1280, 720),
    getDrawingBufferSize: (size) => size.set(1280, 720),
    compileAsync: () => Promise.resolve(),
    // The scene is drawn as the stage's pipeline presents the picture, which hands the renderer its own quad
    render(drawn) {
      if (drawn !== scene && !(drawn.isQuadMesh && drawn.name === 'Render Pipeline')) return
      state.renders++
      const buffer = find()
      if (!buffer) return
      if (!glyphs.sent) glyphs.sent = Float32Array.from(buffer.array)
      else {
        const { start, count } = buffer.updateRanges[0]
        glyphs.sent.set(buffer.array.subarray(start, start + count), start)
      }
    },
  }
  const stage = createStage(renderer, scene, camera, { ready: () => void state.ready++, failed: (part, error) => console.log(`failed: ${part} ${String(error)}`) })
  stage.setOptions({ tier: 'full', bands: true, reduceMotion: false, debug: false, measure: false, without: null })
  // Hands the stage a run and draws frames, with no tick taken, until the stage says it has built and drawn it
  const begin = async (run) => {
    const had = state.ready
    stage.setRun(run)
    stage.setLook(null)
    for (let frame = 0; frame < 200 && state.ready === had; frame++) {
      stage.render()
      await sleep(0)
    }
    if (state.ready === had) throw new Error('The stage never said it was ready')
  }
  // The glyphs written and not yet sent: the labels they belong to, each fourteen glyphs of sixteen floats
  const late = () => {
    const buffer = find()
    const slots = new Set()
    if (!buffer || !glyphs.sent) return slots
    for (let place = 0; place < buffer.array.length; place++) if (!Object.is(buffer.array[place], glyphs.sent[place])) slots.add(Math.floor(place / (14 * 16)))
    return slots
  }
  const glyphsNow = () => Float32Array.from(find()?.array ?? [])
  return { stage, scene, camera, state, begin, late, glyphsNow }
}

// A CPU profile's samples, each with the page's time it was taken at, the milliseconds it stands for, the
// function that was running and whether that function or one that called it builds a shader: three's build and
// generate, a pipeline made or a program linked or asked whether it linked, and the sprite's own picture. A
// pipeline's making is read by the browser's own call, a frame that has no script. Three's method of the same
// name only calls it, and is no sign of one: where the engine has inlined that method into a draw, a sample of
// the draw can be put on a line of it that the draw never runs. The profile's clock is set against the page's by
// a few milliseconds of work in a function of a known name
const marker = '(() => { const at = performance.now(); (function mendsMark() { const until = performance.now() + 5; let spun = 0; while (performance.now() < until) spun++; return spun })(); return at })()'
const builds = (frame) => {
  const name = frame.functionName
  const three = /three/.test(frame.url)
  const browser = frame.url === ''
  return (three && (name === 'build' || name === 'buildAsync' || name === 'generate')) || (browser && (name === 'createRenderPipeline' || name === 'createRenderPipelineAsync' || name === 'linkProgram' || name === 'getProgramParameter')) || name === 'createImpostor'
}
function samplesOf(profile, markAt) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const parent = new Map()
  for (const node of profile.nodes) for (const child of node.children ?? []) parent.set(child, node.id)
  const within = new Map()
  const builder = (id) => {
    if (within.has(id)) return within.get(id)
    const node = nodes.get(id)
    const found = builds(node.callFrame) ? node.callFrame.functionName : parent.has(id) ? builder(parent.get(id)) : null
    within.set(id, found)
    return found
  }
  // Whether a function was called, at any remove, by three's building ahead of a draw
  const early = new Map()
  const ahead = (id) => {
    if (early.has(id)) return early.get(id)
    const name = nodes.get(id).callFrame.functionName
    const found = name === 'compileAsync' || name === 'buildAsync' || name === 'getForRenderAsync' || (parent.has(id) ? ahead(parent.get(id)) : false)
    early.set(id, found)
    return found
  }
  const nameOf = (node) => `${node.callFrame.functionName || '(anonymous)'}${node.callFrame.url ? ` ${node.callFrame.url.replace(/\?.*$/, '').replace(/^.*\//, '')}` : ''}`
  let time = profile.startTime
  const samples = profile.samples.map((id, place) => {
    time += profile.timeDeltas[place]
    const node = nodes.get(id)
    return { time: time / 1000, weight: Math.min(1, profile.timeDeltas[place] / 1000), name: nameOf(node), own: builds(node.callFrame), under: builder(id), ahead: ahead(id) }
  })
  const mark = samples.find((sample) => sample.name.startsWith('mendsMark'))
  if (!mark) throw new Error('The profile holds no sample of the marker, so its clock cannot be set against the page')
  const offset = mark.time - markAt
  for (const sample of samples) sample.time -= offset
  return samples
}

// What a page keeps from its very start, set before any of its own script runs: every frame's callbacks timed
// from outside the game, and when its hold and its result were first written
const watcher = `{
  window.spans = new Float64Array(3 * 32768)
  window.spanCount = 0
  const ask = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (callback) => ask((now) => {
    const begun = performance.now()
    callback(now)
    if (window.spanCount < 32768) { window.spans[3 * window.spanCount] = now; window.spans[3 * window.spanCount + 1] = begun; window.spans[3 * window.spanCount + 2] = performance.now() - begun; window.spanCount++ }
  })
  new MutationObserver(() => {
    const stage = document.querySelector('#stage')
    if (!stage) return
    if (!window.heldWhen && stage.dataset.held === 'true') window.heldWhen = performance.now()
    if (!window.resultWhen && stage.dataset.result) window.resultWhen = performance.now()
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-held', 'data-result'] })
}`
const recorded = '({ held: window.heldWhen ?? null, result: window.resultWhen ?? null, spans: Array.from(window.spans.subarray(0, 3 * window.spanCount)) })'

// The frames a page drew up to a moment, each with the tick it drew, counted back from that moment at sixty
// ticks a second. The callbacks of one frame are one frame, from the first's beginning to the last's end
function framesOf(spans, endWhen, endTick) {
  const frames = []
  let last = null
  let lastNow = -1
  for (let place = 0; place < spans.length; place += 3) {
    const now = spans[place]
    const begun = spans[place + 1]
    const took = spans[place + 2]
    if (begun + took > endWhen - 1) break
    if (last && now === lastNow) {
      last.took = begun + took - last.begun
      continue
    }
    lastNow = now
    last = { begun, took, tick: Math.round(endTick - (endWhen - begun) * 0.06) }
    frames.push(last)
  }
  return frames
}
const longest = (frames, many = 1) => frames.toSorted((a, b) => b.took - a.took).slice(0, many)
const said = (frame) => `${round(frame.took, 1)} ms at tick ${frame.tick}`

const browser = ['holds', 'build', 'first'].some((part) => parts.has(part))
const chrome = browser ? await launch({ port: 9341, width: 1280, height: 720 }) : null
// A tab that keeps the watcher's record from the start of every page it loads
async function tab() {
  const page = await chrome.page()
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: watcher })
  return page
}
// Loads an address in a tab and waits for its hold or its result. The CPU's throttle is set once the page has
// loaded, since a navigation clears it
async function visit(page, query, { name, rate = 1, until = isHeld, timeout = 240000, profile = false } = {}) {
  await page.goto(`${base}?${query}`, 'document.querySelector("#stage")?.dataset.backend')
  let markAt = null
  if (profile) {
    await page.call('Profiler.enable')
    await page.call('Profiler.setSamplingInterval', { interval: 200 })
    await page.call('Profiler.start')
    markAt = await page.evaluate(marker)
  }
  await page.throttle(rate)
  await page.until(until, timeout)
  const taken = profile ? (await page.call('Profiler.stop')).profile : null
  if (profile) await page.call('Profiler.disable')
  // A frame more, so that the picture is the one the attributes were read from
  await sleep(150)
  const picture = await page.shot(name ? `${shots}${name}.png` : undefined)
  const read = await page.attributes()
  const record = await page.evaluate(recorded)
  await page.throttle(1)
  const log = page.log.filter((line) => /^(exception|log error|error)/.test(line) && !/favicon|404/.test(line))
  return { read, picture, log, record, profile: taken, markAt }
}

try {
  if (parts.has('holds')) {
    // Seven held moments of the pilot's run, each loaded three times side by side on each backend: twice plain,
    // which is its floor, and once with the CPU throttled four times, so that the frames fall elsewhere on the
    // way to it. A floor of nothing says the held tick draws one picture. The instances by band are read on each
    // load, and what the rig stands at. Without before, each moment that was kept from before is read against
    // it, by the bounds of two pictures that are the same over the floor the tree had then
    // The last of the moments is one in which a popup of a loss stands in the picture beside a gate's label
    const moments = onlyTicks ?? [600, 1338, 2310, 2460, 2700, 3165, 3250]
    const exact = new Set([2460, 2700, 3165])
    const compared = new Set([600, 1338, 2310, 3165, 3250])
    const tabs = [await tab(), await tab(), await tab()]
    const whole = (found) => `mean ${round(found.mean)}, share ${round(found.share, 5)}`
    for (const [backend, flag] of backends) {
      for (const tick of moments) {
        const names = ['1', '2', 'throttled'].map((which) => `hold-${tick}-${backend}-${which}`)
        const seen = await Promise.all(tabs.map((page, place) => visit(page, `${at(tick)}${flag}`, { name: names[place], rate: place === 2 ? 4 : 1 })))
        const floor = await chrome.compare(seen[0].picture, seen[1].picture)
        const slow = await chrome.compare(seen[0].picture, seen[2].picture)
        const instances = seen.map((one) => JSON.stringify(one.read.instances))
        const rigs = seen.map((one) => JSON.stringify(one.read.rig))
        const logged = seen.flatMap((one) => one.log)
        values[`hold-${tick}-${backend}`] = { floor, slow, reads: seen.map((one) => one.read) }
        const held = seen.every((one) => one.read.backend === backend && one.read.tick === tick)
        row(
          `two loads of tick ${tick}, and a third with the CPU throttled 4 times`,
          backend,
          `the floor of the two plain loads: ${whole(floor)}; the throttled load against a plain one: ${whole(slow)}; data-instances the same on all three: ${new Set(instances).size === 1} (${[...new Set(instances)].join(' / ')}); data-rig ${[...new Set(rigs)].join(' / ')}${logged.length > 0 ? `; logged: ${logged.join(' / ')}` : ''}`,
          before || !exact.has(tick) ? (held && logged.length === 0 ? null : false) : held && logged.length === 0 && floor.mean === 0 && floor.share === 0 && slow.mean <= 1 && slow.share <= 0.001 && new Set(instances).size === 1,
        )
        if (before || !compared.has(tick)) continue
        const kept = ['1', '2'].map((which) => `${root}before/hold-${tick}-${backend}-${which}.png`)
        if (!kept.every((path) => existsSync(path))) {
          row(`tick ${tick} against the picture from before`, backend, 'no picture was kept from before', false)
          continue
        }
        const was = await chrome.compare(load(kept[0]), load(kept[1]))
        const now = await chrome.compare(load(kept[0]), seen[0].picture)
        values[`against-${tick}-${backend}`] = { was, now }
        // Two pictures are the same within the floor's mean and 1 and its share and a thousandth, differ past its
        // mean and 4 or its share and a hundredth, and are unsettled between the two
        const same = now.mean <= was.mean + 1 && now.share <= was.share + 0.001
        const differ = now.mean > was.mean + 4 || now.share > was.share + 0.01
        row(`tick ${tick} against the picture from before`, backend, `${whole(now)}, over the floor the tree had before of ${whole(was)}`, same ? true : differ ? false : 'unsettled')
      }
    }
    for (const page of tabs) await page.close()
  }

  if (parts.has('build')) {
    // A pilot run of Greenwood from its load to its result, on each backend, plain and with the CPU throttled
    // four times, twice each: once with only the frames timed, for the frame at the first gate and the first
    // shot and for the run's worst; and once with a CPU profile beside them, a sample each fifth of a
    // millisecond, for what builds a shader from a second after the run's first tick to its end
    const page = await tab()
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4]) {
        const one = await visit(page, `${pilot}${flag}`, { rate, until: hasResult, timeout: 300000 })
        const ticks = one.read.result.ticks
        const frames = framesOf(one.record.spans, one.record.result, ticks).filter((frame) => frame.tick >= 1)
        const worst = longest(frames, 4)
        const first = longest(frames.filter((frame) => frame.tick >= 115 && frame.tick <= 125))[0]
        values[`run-${backend}-${rate}`] = { read: one.read, worst, first, over8: frames.filter((frame) => frame.took > 8).length, frames: frames.length }
        row(
          `the frames of a pilot run${rate > 1 ? ', CPU throttled 4 times' : ''}`,
          backend,
          `the frame at the first gate and the first shot: ${first ? said(first) : 'none found'}; the run's longest frames from its first tick: ${worst.map(said).join(', ')}; frames over 8 ms: ${frames.filter((frame) => frame.took > 8).length} of ${frames.length}; data-frame-ms ${JSON.stringify(one.read.frameMs)}, data-step-ms ${JSON.stringify(one.read.stepMs)} (mean, worst, the first sixty frames passed over); result ${JSON.stringify(one.read.result)}${one.log.length > 0 ? `; logged: ${one.log.join(' / ')}` : ''}`,
          one.log.length === 0 ? null : false,
        )

        const two = await visit(page, `${pilot}${flag}`, { rate, until: hasResult, timeout: 300000, profile: true })
        const end = two.record.result
        const begins = end - (two.read.result.ticks * 1000) / 60
        const samples = samplesOf(two.profile, two.markAt)
        const inPlay = samples.filter((sample) => sample.time >= begins + 1000 && sample.time <= end)
        const building = inPlay.filter((sample) => sample.under)
        const byName = new Map()
        for (const sample of building) byName.set(sample.under, (byName.get(sample.under) ?? 0) + sample.weight)
        const when = [...new Set(building.map((sample) => Math.round((sample.time - begins) * 0.06)))].toSorted((a, b) => a - b)
        const earlier = samples.filter((sample) => sample.time < begins + 1000 && sample.under)
        const profiled = framesOf(two.record.spans, end, two.read.result.ticks).filter((frame) => frame.tick >= 1)
        const [longestOne] = longest(profiled)
        const ran = new Map()
        for (const sample of samples) if (sample.time >= longestOne.begun && sample.time <= longestOne.begun + longestOne.took) ran.set(sample.name, (ran.get(sample.name) ?? 0) + Math.min(sample.weight, sample.time - longestOne.begun))
        const listed = [...ran.entries()].toSorted((a, b) => b[1] - a[1]).slice(0, 6).map(([name, took]) => `${name} ${round(took, 2)}`).join(', ') || 'no sample'
        values[`profile-${backend}-${rate}`] = { samples: samples.length, inPlay: inPlay.length, building: building.length, byName: [...byName.entries()], when, earlier: round(sum(earlier.map((sample) => sample.weight)), 1), longest: longestOne, ran: [...ran.entries()].toSorted((a, b) => b[1] - a[1]).slice(0, 12) }
        row(
          `what builds a shader in a pilot run, from a second after its first tick to its end${rate > 1 ? ', CPU throttled 4 times' : ''}`,
          backend,
          `${building.length} of ${inPlay.length} samples, ${round(sum(building.map((sample) => sample.weight)), 2)} ms${building.length > 0 ? `, under ${[...byName.entries()].map(([name, took]) => `${name} ${round(took, 2)} ms`).join(', ')}, at ticks ${when.slice(0, 12).join(', ')}${when.length > 12 ? ', and more' : ''}` : ''}; before that second, ${round(sum(earlier.map((sample) => sample.weight)), 1)} ms of the profile under the same names, ${round(sum(earlier.filter((sample) => sample.ahead).map((sample) => sample.weight)), 1)} of them in three's building ahead of a draw; this run's longest frame ${said(longestOne)}, and what ran in it, ms by the profile: ${listed}`,
          before ? null : building.length === 0,
        )
      }
    }
    await page.close()
  }

  if (parts.has('first')) {
    // What is built before a run's first tick costs: the time from the page's load to the run's first tick, read
    // at a hold on that tick, five loads on each backend, and five more with the CPU throttled four times from
    // as soon as the page has begun to load. Beside it, when the page's first frame began, and how many frames it
    // drew before the tick
    const page = await tab()
    for (const [backend, flag] of backends) {
      for (const rate of [1, 4]) {
        const found = []
        for (let time = 0; time < 5; time++) {
          await page.call('Page.navigate', { url: `${base}?${pilot}&at=${1 / 60}${flag}` })
          await page.throttle(rate)
          await page.until(isHeld, 120000)
          const record = await page.evaluate(recorded)
          const read = await page.attributes()
          await page.throttle(1)
          const frames = framesOf(record.spans, record.held + 2, 1)
          found.push({ held: record.held, firstFrame: frames[0]?.begun ?? null, frames: frames.length, longest: Math.max(...frames.map((frame) => frame.took)), tick: read.tick })
        }
        values[`first-${backend}-${rate}`] = found
        const helds = found.map((one) => one.held)
        const waits = found.map((one) => one.held - one.firstFrame)
        row(
          `from the page's load to the run's first tick${rate > 1 ? ', CPU throttled 4 times' : ''}`,
          backend,
          `${round(median(helds))} ms by the median of five (${round(Math.min(...helds))} to ${round(Math.max(...helds))}); of that, from the page's first frame to the tick ${round(median(waits))} ms (${round(Math.min(...waits))} to ${round(Math.max(...waits))}), over ${median(found.map((one) => one.frames))} frames, the longest of them ${round(median(found.map((one) => one.longest)), 1)} ms; held at tick ${[...new Set(found.map((one) => one.tick))].join(', ')}`,
          found.every((one) => one.tick === 1) ? null : false,
        )
      }
    }
    await page.close()
  }

  if (parts.has('order')) {
    // The drawers' order, measured: the stage itself is driven here through the pilot's run of Greenwood, a
    // tick a frame, and after every frame the labels' glyphs as the drawers left them are read against what the
    // renderer was sent of them in that frame. A glyph written and not sent is a label a frame late. The frames
    // in which the rules queued a gate or a loss are the ones that raise a popup, and each of those is read to
    // have written glyphs at all
    const { stage, begin, late, glyphsNow } = nodeStage()
    const run = runOf('greenwood')
    await begin(run)
    let frames = 0
    let lateFrames = 0
    let raised = 0
    let raisedWrote = 0
    let raisedLate = 0
    let place = 0
    const first = []
    while (!run.result && run.tick < 6000) {
      const was = glyphsNow()
      run.advance(tickLength, idle)
      let popup = false
      place = run.cues.read(place, (kind) => void (popup ||= kind === 'gate' || kind === 'loss'))
      stage.render()
      frames++
      const slots = late()
      if (slots.size > 0) {
        lateFrames++
        if (first.length < 4) first.push(`tick ${run.tick}, labels ${[...slots].join(' and ')}`)
      }
      if (!popup) continue
      raised++
      const now = glyphsNow()
      if (now.some((value, index) => !Object.is(value, was[index]))) raisedWrote++
      if (slots.size > 0) raisedLate++
    }
    stage.dispose()
    values.order = { frames, lateFrames, raised, raisedWrote, raisedLate, first }
    row(
      'a label written in a frame is sent by the labels in that frame: the stage driven in Node through the pilot\'s run, a tick a frame',
      'node',
      `${frames} frames; frames that left a glyph written and not sent: ${lateFrames}${first.length > 0 ? ` (the first: ${first.join('; ')})` : ''}; frames in which a gate or a loss raised a popup: ${raised}, of which ${raisedWrote} wrote glyphs and ${raisedLate} left one unsent`,
      before ? null : lateFrames === 0 && raised > 0 && raisedWrote === raised,
    )
  }

  if (parts.has('rig')) {
    // The rig, measured: the stage itself is driven here through the pilot's run of Greenwood by six patterns
    // of frames, and the camera is read at every instant drawn, a tick and how far past it. A pattern's frames
    // are counted in quarters of a tick, so that every instant it draws is one the first pattern draws too: a
    // quarter of a tick a frame; a tick a frame; half a tick; two ticks at once; five at once, which is the most
    // a frame takes; and frames of one to ten quarters, mixed. Where the camera stands and how it is turned must be the same at the same instant
    // whatever frames fell on the way. Then a run begun again on the same stage is read against a new stage's
    const upTo = 3300
    const patterns = [
      { name: 'a quarter of a tick a frame', quarters: () => 1 },
      { name: 'a tick a frame', quarters: () => 4 },
      { name: 'half a tick a frame', quarters: () => 2 },
      { name: 'two ticks a frame', quarters: () => 8 },
      { name: 'five ticks a frame, the most a frame takes', quarters: () => 20 },
      { name: 'frames of one to ten quarters of a tick, mixed', quarters: (frame) => 1 + ((frame * 7919 + ((frame * 31) % 17)) % 10) },
    ]
    const key = (run) => `${run.tick}:${Math.round(run.alpha * 4)}`
    const read = (camera) => [...camera.position.toArray(), ...camera.quaternion.toArray()]
    async function poses(quarters, kept = new Map()) {
      const { stage, camera, begin } = nodeStage()
      const run = runOf('greenwood')
      await begin(run)
      kept.set(key(run), read(camera))
      for (let frame = 0; run.tick < upTo; frame++) {
        run.advance(quarters(frame) / 240, idle)
        stage.render()
        kept.set(key(run), read(camera))
      }
      return { kept, stage, camera, begin }
    }
    const reference = await poses(patterns[0].quarters)
    const found = []
    for (const { name, quarters } of patterns.slice(1)) {
      const { kept, stage } = await poses(quarters)
      stage.dispose()
      let worst = 0
      let worstAt = ''
      let differ = 0
      for (const [instant, pose] of kept) {
        const against = reference.kept.get(instant)
        if (!against) throw new Error(`The first pattern drew no instant ${instant}`)
        const off = Math.max(...pose.map((value, index) => Math.abs(value - against[index])))
        if (off > 1e-9) differ++
        if (off > worst) {
          worst = off
          worstAt = instant
        }
      }
      found.push({ name, instants: kept.size, differ, worst, worstAt })
    }
    // A run begun again: the same stage is handed a new run, and its first frame is read against a new stage's
    const fresh = reference.kept.get('0:0')
    await reference.begin(runOf('greenwood'))
    const again = read(reference.camera)
    reference.stage.dispose()
    const begunOff = Math.max(...again.map((value, index) => Math.abs(value - fresh[index])))
    values.rig = { found, begunOff }
    row(
      'the camera at the same instant, whatever frames fell on the way: the stage driven in Node through the pilot\'s run to tick 3300, each pattern against a quarter of a tick a frame',
      'node',
      `${found.map((one) => `${one.name}: ${one.instants} instants, ${one.differ} that differ by more than a billionth, the most ${one.worst.toExponential(2)}${one.differ > 0 ? ` at tick and quarter ${one.worstAt}` : ''}`).join('; ')}; a run begun again on a stage that has played to tick ${upTo}, its first frame against a new stage's: off by ${begunOff.toExponential(2)}`,
      before ? null : found.every((one) => one.differ === 0) && begunOff <= 1e-9,
    )

    // And that the rig keeps none of the depth it stands off the mass by, and mixes the two values the world
    // holds of it: a run is stood half a tick past tick 600 and the world's two values are set here by hand.
    // Any two that mix to the same must give one camera, whatever was drawn before; and a depth must move it
    if (!before) {
      const { stage, camera, begin } = nodeStage()
      const run = runOf('greenwood')
      await begin(run)
      while (run.tick < 600) run.advance(tickLength, idle)
      run.advance(tickLength / 2, idle)
      const drawn = (last, now) => {
        run.world.depth[0] = last
        run.world.depth[1] = now
        stage.render()
        return read(camera)
      }
      const off = (a, b) => Math.max(...a.map((value, index) => Math.abs(value - b[index])))
      const level = drawn(3, 3)
      const mixed = Math.max(off(drawn(2, 4), level), off(drawn(4, 2), level), off(drawn(0, 6), level))
      // A depth far off is drawn, and then the first again: a rig that kept any of it would stand elsewhere
      drawn(40, 40)
      const keeps = off(drawn(3, 3), level)
      const moves = off(drawn(0, 0), level)
      // A quarter of the way from one tick to the next, the mix is a quarter of the way too
      const quarter = runOf('greenwood')
      const other = nodeStage()
      await other.begin(quarter)
      while (quarter.tick < 600) quarter.advance(tickLength, idle)
      quarter.advance(tickLength / 4, idle)
      const quarterDrawn = (last, now) => {
        quarter.world.depth[0] = last
        quarter.world.depth[1] = now
        other.stage.render()
        return read(other.camera)
      }
      const byQuarter = off(quarterDrawn(2, 6), quarterDrawn(3, 3))
      stage.dispose()
      other.stage.dispose()
      values.rigMix = { alpha: run.alpha, mixed, keeps, moves, quarterAlpha: quarter.alpha, byQuarter }
      row(
        "the rig keeps none of the depth and mixes the world's two values: the camera, half a tick past tick 600, with the two set by hand",
        'node',
        `2 and 4, 4 and 2, and 0 and 6 against 3 and 3: off by ${mixed.toExponential(2)} at the most; 3 and 3 drawn again after 40 and 40: off by ${keeps.toExponential(2)}; none against 3 and 3: off by ${round(moves, 3)}; a quarter of a tick past, 2 and 6 against 3 and 3: off by ${byQuarter.toExponential(2)}`,
        mixed <= 1e-9 && keeps === 0 && moves > 0.01 && byQuarter <= 1e-9,
      )
    }
  }

  if (parts.has('step')) {
    // The time of one step of the rules here in Node: a mean over 10,000 steps of a run in play, the run begun
    // again at its result and the making of a run left out, the median of five passes, on the core's own small
    // level and on Greenwood
    const cases = [
      { name: 'the fixture, unsteered', id: 'fixture', options: { pilot: false } },
      { name: 'the fixture, piloted', id: 'fixture', options: {} },
      { name: 'the fixture, piloted from 1,500 units', id: 'fixture', options: { mass: 1500 } },
      { name: 'Greenwood, piloted', id: 'greenwood', options: {} },
      { name: 'Greenwood, piloted from 1,500 units', id: 'greenwood', options: { mass: 1500 } },
    ]
    const found = []
    for (const { name, id, options } of cases) {
      const passes = []
      for (let pass = 0; pass < 5; pass++) {
        let steps = 0
        let spent = 0
        while (steps < 10000) {
          const run = runOf(id, options)
          const from = performance.now()
          for (; steps < 10000 && !run.result; steps++) run.advance(tickLength, idle)
          spent += performance.now() - from
        }
        passes.push((spent / 10000) * 1000)
      }
      found.push({ name, passes: passes.map((one) => round(one, 2)), median: round(median(passes), 2) })
    }
    values.step = found
    row('the time of one step in Node, a mean over 10,000 steps of a run in play, the median of five passes', 'node', found.map((one) => `${one.name} ${one.median} µs (${Math.min(...one.passes)} to ${Math.max(...one.passes)})`).join('; '), null)
  }

  if (parts.has('make')) {
    // What a run's first tick makes of what a phase or a kind keeps of its world. Such a thing is a typed array,
    // or is put in a WeakMap beside the world or one of its crowds, so every typed array made and every entry
    // put in a WeakMap is counted: as the run is made, in its first tick, and over the sixty ticks after it
    const typed = ['Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float32Array', 'Float64Array']
    const made = (work) => {
      const count = { arrays: 0, kept: 0 }
      const own = typed.map((name) => globalThis[name])
      const set = Reflect.get(WeakMap.prototype, 'set')
      typed.forEach((name, place) => {
        const counted = new Proxy(own[place], {
          construct(target, handed) {
            count.arrays += 1
            return Reflect.construct(target, handed)
          },
        })
        Reflect.set(globalThis, name, counted)
      })
      Reflect.set(WeakMap.prototype, 'set', function counting(key, value) {
        count.kept += 1
        return Reflect.apply(set, this, [key, value])
      })
      try {
        work()
      } finally {
        typed.forEach((name, place) => Reflect.set(globalThis, name, own[place]))
        Reflect.set(WeakMap.prototype, 'set', set)
      }
      return count
    }
    const found = []
    for (const { name, id } of [
      { name: 'the fixture', id: 'fixture' },
      { name: 'Greenwood', id: 'greenwood' },
    ]) {
      const runs = []
      const making = made(() => void runs.push(runOf(id)))
      const first = made(() => void runs[0].advance(tickLength, idle))
      const next = made(() => {
        for (let tick = 0; tick < 60; tick++) runs[0].advance(tickLength, idle)
      })
      found.push({ name, making, first, next, bodies: runs[0].world.bodies.count, shots: runs[0].world.shots.count })
    }
    values.make = found
    const tally = (count) => `${count.arrays} typed arrays and ${count.kept} entries in a WeakMap`
    row(
      "what the first tick of the pilot's run makes of what a phase or a kind keeps: typed arrays made and entries put in a WeakMap",
      'node',
      found.map((one) => `${one.name}: as the run is made ${tally(one.making)}; in its first tick ${tally(one.first)}; in the sixty ticks after ${tally(one.next)}`).join('; '),
      before ? null : found.every((one) => one.first.arrays + one.first.kept + one.next.arrays + one.next.kept === 0 && one.making.kept > 0),
    )
  }
} finally {
  // Named for the parts run, so that a run of some parts keeps what a run of the others wrote
  const label = [...parts].join('-')
  writeFileSync(`${shots}table-${label}.md`, `| Check | Backend | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values-${label}.json`, JSON.stringify(values, (key, value) => (key === 'picture' ? undefined : value), 1))
  await chrome?.close()
}
