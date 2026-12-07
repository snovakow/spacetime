// The checks of the tiers, the governor, the pipeline, the flash rule and the switch to WebGL 2. Each prints a
// row of one table, which is saved beside the screenshots, under checks/shots/tiers/.
//
//   node --experimental-strip-types checks/tiers.mjs [base] [webgpu | webgl] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The
// parts are step, tier, governor, lose, crash, cycle, pictures, glow, sight, flash, rule and timing, all of them
// unless some are named, on both backends unless one is. step is run here in Node and needs neither a server
// nor a browser: the governor is driven with a stand-in for the host, frame by frame. Times are read one tab at
// a time, and mean nothing while anything else is at work on the machine.
//
// pictures, glow, sight, flash, rule and a part of cycle make a page of their own with the screenshots, outside
// src, and take it down again: Greenwood under a made-up look that has what the plain look lacks, bars that
// emit, three nodes of its own over the whole picture, a flash asked for at the commonest cues and a second
// variant that emits nothing; and Greenwood again under a look that asks for a flash at the gates alone.
//
// rule proves that the stage keeps its flash rule across what it takes up in play. Each of its rows fails with
// the stage's keeping taken out: the first three where a new rule is made at everything taken up, the fourth
// where none is made for a new run, the last two where none is made as the motion setting changes.
//
// crash ends the browser's GPU process through the debugging port during a pilot's run, in a browser of its
// own, and reads whether the run went on from the same tick on WebGL 2
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { createFlashRule, flashNumbers } from '../src/core/render/flash.ts'
import { qualityOf } from '../src/core/render/quality.ts'
import { governor } from '../src/core/shell/governor.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, load, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['step', 'tier', 'governor', 'lose', 'crash', 'cycle', 'pictures', 'glow', 'sight', 'flash', 'rule', 'timing']
const narrowed = given.filter((word) => word === 'webgpu' || word === 'webgl')
const named = given.filter((word) => !narrowed.includes(word))
const parts = new Set(named.length > 0 ? named : all)
const unknown = [...parts].filter((part) => !all.includes(part))
if (unknown.length > 0) {
  console.error(`Parts: ${all.join(', ')}`)
  exit(2)
}
const shots = fileURLToPath(new URL('./shots/tiers/', import.meta.url))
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
].filter(([backend]) => narrowed.length === 0 || narrowed.includes(backend))
const tiers = ['phone', 'mid', 'full']
const stage = 'document.querySelector("#stage")'
const said = (page, word) => page.log.filter((line) => line.includes(word))
const quiet = (page) => page.log.filter((line) => !line.includes('THREE.Clock') && !line.startsWith('info:') && !line.startsWith('debug:') && !line.includes('[vite]'))

// Two pictures against a floor: the same within the floor's mean and 1 and its share and a thousandth, and
// different past its mean and 4 or its share and a hundredth. Between two backends the share is the edge-aware
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const differs = (floor, across) => floor.mean <= 1 && (across.mean > floor.mean + 4 || across.share > floor.share + 0.01)
const measured = (found) => `mean ${round(found.mean)}, share ${round(found.share, 5)}, edge-aware ${round(found.edge, 5)}`

// The rules here, as the page plays them: Greenwood on seed 1, to its result
const greenwood = game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === 'greenwood')
function played(pilot, each) {
  const run = createRun(greenwood, { ...startOf(game, greenwood, emptyProgress), seed: 1, pilot })
  while (!run.result) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    each?.(run)
  }
  return run
}

// Every flash a look asks for over the pilot's run of Greenwood on seed 1, by the tick of its cue, in order
function asksOf(flashes) {
  const asks = []
  let place = 0
  const run = played(true, (each) => {
    place = each.cues.read(place, (kind, _s, _x, _amount, tick) => {
      if (flashes[kind]) asks.push([tick, flashes[kind]])
    })
  })
  return { asks, result: run.result }
}

// What the flash rule makes of some asks by the time a run stands at a tick: the ticks of the cues at which what
// it allows rose, the most it let through in one second, and what it allows at that tick. A cue carries the tick
// of the step that fired it, and the run stands one tick on when the stage hears it, so a run at a tick has
// heard the cues of every tick before it. forgets are ticks of the run from which the asks are put to a new
// rule, as a stage does that makes one at everything it takes up; with none, one rule hears them all
function heard(asks, upTo = Infinity, forgets = []) {
  let rule = createFlashRule(false)
  const began = []
  let next = 0
  for (const [tick, ask] of asks) {
    if (tick >= upTo) break
    for (; next < forgets.length && tick >= forgets[next]; next++) rule = createFlashRule(false)
    const was = rule.at(tick, 0)
    rule.ask(ask, tick)
    if (rule.at(tick, 0) > was) began.push(tick)
  }
  for (; next < forgets.length && forgets[next] <= upTo; next++) rule = createFlashRule(false)
  return { began, most: rule.most, level: Number.isFinite(upTo) ? rule.at(upTo, 0) : 0 }
}

// ───── The page of the made-up look ─────

// The flashes the made-up look asks for, by the kind of cue: the commonest there are, each over the whole picture
const flashAsks = { shot: { seconds: 0.25, strength: 1, full: true }, hit: { seconds: 0.4, strength: 0.8, full: true }, kill: { seconds: 0.25, strength: 1, full: true }, gate: { seconds: 0.5, strength: 1, full: true } }
// The flashes the second made-up look asks for
const gateAsks = { gate: { seconds: 0.5, strength: 1, full: true } }
// Where its bars stand along the strip, and how high over it
const bars = [60, 160, 260, 360, 460]
const pageFiles = {
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width" />\n    <link rel="icon" href="data:," />\n    <title>A made-up look</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.ts"></script>\n  </body>\n</html>\n',
  'page.ts': [
    "import { mount } from '/src/core/page.ts'",
    "import { game } from '/src/games/spacetime/game.ts'",
    "const journey = game.journeys.find((one) => one.levels.some((level) => level.id === 'greenwood'))",
    "const level = journey?.levels.find((one) => one.id === 'greenwood')",
    "const root = document.getElementById('root')",
    "if (!root || !journey || !level) throw new Error('The page has nothing to put the game in, or no level to play')",
    'mount({',
    '  root,',
    "  game: { id: 'made-up', title: 'Made up', journeys: [{ ...journey, levels: [{ ...level, id: 'dressed', look: 'madeUp' }, { ...level, id: 'gated', look: 'gated' }] }] },",
    "  looks: { madeUp: () => import('./look.ts'), gated: () => import('./gated.ts') },",
    "  site: 'made-up',",
    '})',
    '',
  ].join('\n'),
  'look.ts': [
    "import { mix, smoothstep, vec3, vec4 } from 'three/tsl'",
    "import { BoxGeometry, Group, Mesh, MeshStandardNodeMaterial } from 'three/webgpu'",
    "import { defineLook } from '/src/core/kit.ts'",
    "import type { Part, PipelineNode } from '/src/core/kit.ts'",
    '// Bars that emit, across the strip and over it: the only things in the picture that glow',
    'const scenery: Part = (context) => {',
    '  const group = new Group()',
    "  const material = new MeshStandardNodeMaterial({ color: '#181818', emissive: context.palette.glow, emissiveIntensity: 3 })",
    '  const geometry = new BoxGeometry(7, 0.5, 0.5)',
    `  for (const s of ${JSON.stringify(bars)}) {`,
    '    const bar = new Mesh(geometry, material)',
    '    context.shape.place(s, 0, 3, bar.position)',
    '    group.add(bar)',
    '  }',
    '  return { object: group, dispose: () => (geometry.dispose(), material.dispose()) }',
    '}',
    '// A cooler picture, brightened whole by the flash the rule allows',
    'const tint: PipelineNode = (context, _pass, before) => vec4(before.rgb.mul(vec3(0.7, 0.85, 1.25)).add(vec3(context.nodes.flash)), before.a)',
    "// What lies far from the camera fades towards blue, by the depth the scene was drawn with",
    'const far: PipelineNode = (_context, pass, before) => vec4(mix(before.rgb, vec3(0.04, 0.1, 0.3), smoothstep(30, 110, pass.viewZ.negate()).mul(0.7)), before.a)',
    "// The glow, laid over four times more",
    'const spread: PipelineNode = (_context, pass, before) => vec4(before.rgb.add(pass.glow.rgb.mul(4)), before.a)',
    'export default defineLook({',
    "  id: 'made-up',",
    "  palette: { strip: '#7a5c9c', glow: '#ff7a1a' },",
    '  scenery,',
    '  pipeline: { tint, far, spread },',
    `  flash: ${JSON.stringify(flashAsks)},`,
    "  variants: [{ id: 'lit' }, { id: 'unlit', palette: { glow: '#000000' } }],",
    '})',
    '',
  ].join('\n'),
  'gated.ts': ["import { defineLook } from '/src/core/kit.ts'", '// A flash at the gates alone, the last of which the pilot passes two thirds of the way through its run', `export default defineLook({ id: 'gated', flash: ${JSON.stringify(gateAsks)} })`, ''].join('\n'),
}
const pageFolder = `${shots}page/`
const madeUp = `${base}checks/shots/tiers/page/index.html`
const needsPage = ['cycle', 'pictures', 'glow', 'sight', 'flash', 'rule'].some((part) => parts.has(part))
if (needsPage) {
  rmSync(pageFolder, { recursive: true, force: true })
  mkdirSync(pageFolder, { recursive: true })
  for (const [name, text] of Object.entries(pageFiles)) writeFileSync(`${pageFolder}${name}`, text)
}

// ───── The governor, driven here ─────

// A stand-in for the host: a store of the few things the governor reads, and frames handed to it one by one.
// Each frame is followed by whatever the governor left to be done once the frame was over
function standIn({ tier = 'full', flag = null, quality = 'auto' } = {}) {
  let state = { tier, screen: 'playing', settings: { quality } }
  let listener = () => {}
  const lines = []
  const steps = []
  let frames = 0
  const host = { store: { getState: () => state, setState: (change) => void (state = { ...state, ...change }) }, flags: { tier: flag }, onFrame: (listening) => ((listener = listening), () => {}) }
  const log = console.info
  governor(host)
  return {
    said: lines,
    steps,
    get tier() {
      return state.tier
    },
    set(change) {
      state = { ...state, ...change }
    },
    // Some frames of a run, each this long
    async frames(run, count, seconds) {
      for (let frame = 0; frame < count; frame++) {
        const was = state.tier
        console.info = (line) => void lines.push(line)
        listener({ run, sequence: null, tick: frame, alpha: 0, seconds: typeof seconds === 'function' ? seconds(frame) : seconds })
        await Promise.resolve()
        console.info = log
        frames++
        if (state.tier !== was) steps.push({ frame: frames, from: was, to: state.tier })
      }
    },
  }
}

async function step() {
  const [a, b, c] = [{}, {}, {}]
  const told = (one) => one.steps.map((each) => `${each.from} to ${each.to} at frame ${each.frame}`).join(', ') || 'none'

  const steady = standIn()
  await steady.frames(a, 3000, 1 / 60)
  row('a run at sixty frames a second, from the full tier, is left at it', 'node', `3,000 frames a sixtieth of a second apart: steps ${told(steady)}; the tier ${steady.tier}`, steady.steps.length === 0 && steady.tier === 'full')

  const slow = standIn()
  await slow.frames(a, 1000, 1 / 30)
  row(
    'a run at thirty frames a second steps down a tier, and then another, each after sixty frames passed over and a mean over a hundred and twenty',
    'node',
    `1,000 frames a thirtieth of a second apart: steps ${told(slow)}; the tier ${slow.tier}; the console: ${slow.said.join(' | ')}`,
    slow.steps.length === 2 && slow.steps[0].frame === 181 && slow.steps[0].to === 'mid' && slow.steps[1].frame === 361 && slow.steps[1].to === 'phone' && slow.said.length === 2 && slow.said.every((line) => line.includes('steps down')),
  )

  const edge = { under: standIn(), over: standIn() }
  await edge.under.frames(a, 600, 1 / 50 - 1e-5)
  await edge.over.frames(a, 600, 1 / 50 + 1e-5)
  row("the full tier's own time is where it steps", 'node', `600 frames each: a hundredth of a millisecond under a fiftieth of a second, steps ${told(edge.under)}; a hundredth over, steps ${told(edge.over)}`, edge.under.steps.length === 0 && edge.over.steps[0]?.to === 'mid')

  const pinned = { flag: standIn({ flag: 'full' }), setting: standIn({ quality: 'full' }) }
  await pinned.flag.frames(a, 1000, 1 / 20)
  await pinned.setting.frames(a, 1000, 1 / 20)
  row('a tier pinned by the address or by the setting is left alone', 'node', `1,000 frames a twentieth of a second apart: pinned by the address, steps ${told(pinned.flag)}; pinned by the setting, steps ${told(pinned.setting)}`, pinned.flag.steps.length === 0 && pinned.setting.steps.length === 0 && pinned.flag.said.length === 0)

  const stall = standIn()
  await stall.frames(a, 1000, (frame) => (frame === 300 ? 5 : 1 / 60))
  row('one frame that takes five seconds among a thousand steps nothing', 'node', `steps ${told(stall)}`, stall.steps.length === 0)

  const paused = standIn()
  paused.set({ screen: 'paused' })
  await paused.frames(a, 1000, 1 / 20)
  row('frames drawn while the run is paused are not timed', 'node', `1,000 frames a twentieth of a second apart on the pause screen: steps ${told(paused)}`, paused.steps.length === 0)

  const up = standIn({ tier: 'phone' })
  await up.frames(a, 600, 1 / 60)
  const during = up.steps.length
  await up.frames(b, 600, 1 / 60)
  const afterSecond = up.tier
  await up.frames(c, 600, 1 / 60)
  row(
    'a tier is stepped up from only as the next run begins, by the run before it, a tier each run',
    'node',
    `three runs of 600 frames a sixtieth of a second apart, from the phone tier: steps in the first run ${during}; all steps ${told(up)}; the tier after the second run ${afterSecond}, and at the end ${up.tier}; the console: ${up.said.join(' | ')}`,
    during === 0 && up.steps.length === 2 && up.steps[0].frame === 601 && up.steps[0].to === 'mid' && up.steps[1].frame === 1201 && up.steps[1].to === 'full' && up.said.every((line) => line.includes('steps up')),
  )

  const apart = standIn({ tier: 'phone' })
  await apart.frames(a, 600, 1 / 60)
  await apart.frames(null, 300, 1 / 60)
  await apart.frames(b, 600, 1 / 60)
  row(
    'a run that kept up steps the tier up as the next run begins, with a screen of no run between the two',
    'node',
    `a run of 600 frames a sixtieth of a second apart from the phone tier, then 300 frames with no run, as on a card or in a passage, then another run: steps ${told(apart)}`,
    apart.steps.length === 1 && apart.steps[0].frame === 901 && apart.steps[0].to === 'mid',
  )

  const settled = standIn()
  await settled.frames(a, 250, 1 / 30)
  const fell = settled.tier
  await settled.frames(a, 1200, 1 / 60)
  await settled.frames(b, 1200, 1 / 60)
  await settled.frames(c, 1200, 1 / 60)
  row('a tier stepped down from is not stepped up to again', 'node', `a run slow for 250 frames, then three runs' worth at sixty a second: steps ${told(settled)}; the tier after the slow frames ${fell}, and at the end ${settled.tier}`, fell === 'mid' && settled.steps.length === 1 && settled.tier === 'mid')

  const short = standIn({ tier: 'phone' })
  await short.frames(a, 100, 1 / 60)
  await short.frames(b, 600, 1 / 60)
  row('a run too short to give a mean steps nothing up', 'node', `a run of 100 frames and then another: steps ${told(short)} (the second run's own, at the third, would come at frame 701)`, short.steps.length === 0)
}

// ───── The pages ─────

async function live() {
  const chrome = await launch({ port: 9355, width: 1280, height: 720 })
  const open = async (address, until = `${stage}?.dataset.held === "true"`, timeout = 150000, before = null) => {
    const page = await chrome.page()
    if (before) await before(page)
    await page.goto(address, stage)
    if (until) await page.until(until, timeout)
    return page
  }
  const finished = `${stage}?.dataset.result`
  // The made-up page, played by the pilot from Retry. The page starts the pilot's run at once, before the look
  // has come; once it has, the run is paused and tried again, so that the stage takes the run and its look
  // together and every cue of the run is heard under the look
  const fromRetry = async (query, until, { timeout = 150000, before = null, look = 'made-up' } = {}) => {
    const page = await open(`${madeUp}${query}`, `${stage}?.dataset.look === "${look}" && ${stage}?.dataset.screen === "playing"`, 150000, before)
    await retry(page)
    if (until) await page.until(until, timeout)
    return page
  }
  const retry = async (page) => {
    await page.hold('KeyP', 30)
    await page.until('document.querySelector(".paused .retry")')
    await page.evaluate('document.querySelector(".paused .retry").click()')
    await page.until(`${stage}?.dataset.screen === "playing"`)
  }
  const held = `${stage}?.dataset.held === "true"`
  // Slow frames, as a device that cannot keep up gives: some milliseconds burnt before every frame, until cooled
  const burn = (page, ms) => page.evaluate(`(() => { const spin = () => { const from = performance.now(); while (performance.now() - from < ${ms}) {} window.burning = requestAnimationFrame(spin) }; window.burning = requestAnimationFrame(spin) })()`)
  const cool = (page) => page.evaluate('cancelAnimationFrame(window.burning)')
  // Burns until the governor has stepped down to a tier, and gives the tick its console line says it stepped at
  const stepDown = async (page, to) => {
    await burn(page, 40)
    await page.until(`${stage}?.dataset.tier === "${to}"`, 40000)
    await cool(page)
    const line = said(page, `to ${to} at tick`).at(-1) ?? ''
    return { line, tick: Number(/at tick (\d+)/.exec(line)?.[1] ?? NaN) }
  }
  // How bright a picture is, as the mean of all its values, 0 to 255
  const bright = async (picture) => (await chrome.rows(picture, 0, 720)).mean
  try {
    if (parts.has('tier')) {
      // On a screen of three device pixels to one of the page's, so that each tier's own cap is what is read
      const dense = (page) => page.call('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 3, mobile: false })
      values.tier = {}
      for (const [backend, flag] of backends) {
        const reads = await Promise.all(
          tiers.map(async (tier) => {
            const page = await open(`${base}?level=greenwood&pilot&seed=1&at=38.5&tier=${tier}${flag}`, undefined, undefined, dense)
            const read = await page.attributes()
            const canvas = await page.evaluate(`(() => { const canvas = document.querySelector('#stage canvas'); return { width: canvas.width, across: canvas.clientWidth, device: devicePixelRatio } })()`)
            await page.shot(`${shots}tier-${tier}-${backend}.png`)
            await page.close()
            return { tier, read, canvas }
          }),
        )
        for (const { tier, read, canvas } of reads) {
          const ratio = canvas.width / canvas.across
          const bodies = read.instances.bodies.reduce((sum, one) => sum + one, 0)
          values.tier[`${backend}-${tier}`] = { tier: read.tier, backend: read.backend, canvas, ratio, instances: read.instances, draws: read.draws, tick: read.tick, count: read.count }
          row(
            `?tier=${tier} reads back, with the pixel ratio the tier sets`,
            backend,
            `data-tier ${read.tier}, data-backend ${read.backend}; the device's ratio ${canvas.device}, the canvas ${canvas.width} pixels over ${canvas.across} of the page's, a ratio of ${round(ratio)}, the tier's ${qualityOf(tier).pixelRatio}; held at tick ${read.tick}, count ${read.count}: units by band ${JSON.stringify(read.instances.units)}, bodies ${JSON.stringify(read.instances.bodies)}, ${bodies} in all, the tier's most ${qualityOf(tier).instances}; draws ${JSON.stringify(read.draws)}`,
            read.tier === tier && read.backend === backend && canvas.device === 3 && Math.abs(ratio - qualityOf(tier).pixelRatio) < 0.01 && ratio <= 2 && bodies <= qualityOf(tier).instances,
          )
        }
        const counts = new Set(reads.map(({ read }) => `${read.tick}:${read.count}`))
        row('the run stands at the same tick on the same count at every tier', backend, [...counts].join(', '), counts.size === 1)
      }
      const guessed = await open(`${base}?level=greenwood&pilot&seed=1&at=3`)
      const read = await guessed.attributes()
      row('with no tier named, the first guess on this Mac', 'webgpu', `data-tier ${read.tier}; cores ${await guessed.evaluate('navigator.hardwareConcurrency')}, memory ${await guessed.evaluate('navigator.deviceMemory ?? 0')} GiB, a coarse pointer ${await guessed.evaluate('matchMedia("(pointer: coarse)").matches')}`, null)
      await guessed.close()
    }

    if (parts.has('governor')) {
      // One tab at a time: the governor reads the time from one frame to the next
      values.governor = {}
      const watch = async (query, seconds) => {
        const page = await open(`${base}${query}`, `${stage}?.dataset.tier`)
        const seen = [[0, (await page.attributes()).tier]]
        const start = Date.now()
        while (Date.now() - start < seconds * 1000) {
          await sleep(100)
          const tier = (await page.attributes()).tier
          if (tier !== seen.at(-1)[1]) seen.push([round((Date.now() - start) / 1000, 1), tier])
        }
        const lines = said(page, 'Quality steps')
        await page.close()
        return { seen, lines }
      }
      for (const [backend, flag] of backends) {
        const loaded = await watch(`?level=greenwood&pilot&seed=1&load=30${flag}`, 20)
        const pinned = await watch(`?level=greenwood&pilot&seed=1&load=30&tier=full${flag}`, 14)
        const free = await watch(`?level=greenwood&pilot&seed=1${flag}`, 14)
        const busy = await watch(`?level=greenwood&pilot&seed=1&load=8${flag}`, 14)
        values.governor[backend] = { loaded, pinned, free, busy }
        const walk = (found) => found.seen.map(([at, tier]) => `${tier} at ${at} s`).join(', ')
        row(
          'with no tier named and 30 ms burnt in every frame, the governor steps down, and says so',
          backend,
          `data-tier over 20 s: ${walk(loaded)}; the console: ${loaded.lines.join(' | ') || 'nothing'}`,
          loaded.seen.map(([, tier]) => tier).join() === 'full,mid,phone' && loaded.lines.length === 2 && loaded.lines.every((line) => line.includes('steps down')),
        )
        row('with the tier named, the same load steps nothing', backend, `data-tier over 14 s: ${walk(pinned)}; the console: ${pinned.lines.join(' | ') || 'nothing'}`, pinned.seen.length === 1 && pinned.seen[0][1] === 'full' && pinned.lines.length === 0)
        row('with no load, and with 8 ms burnt, nothing steps', backend, `data-tier over 14 s with no load: ${walk(free)}; with 8 ms: ${walk(busy)}; the console: ${[...free.lines, ...busy.lines].join(' | ') || 'nothing'}`, free.seen.length === 1 && busy.seen.length === 1 && free.lines.length + busy.lines.length === 0)
      }
    }

    if (parts.has('lose')) {
      const expected = played(true).result
      values.lose = { expected: { count: expected.count, ticks: expected.ticks } }
      const page = await open(`${base}?level=greenwood&pilot&seed=1&tier=full&lose=20`, finished)
      const read = await page.attributes()
      values.lose.forced = { lost: read.lostTick, resumed: read.resumedTick, backend: read.backend, result: read.result, log: quiet(page) }
      row(
        "a pilot's run with ?lose=20 goes on from the same tick on WebGL 2, and ends on the count the tests report",
        'webgpu, then webgl',
        `data-lost-tick ${read.lostTick}, data-resumed-tick ${read.resumedTick}; data-backend at the end ${read.backend}; data-result ${JSON.stringify(read.result)}, the rules here ${expected.count} in ${expected.ticks} ticks; the console: ${quiet(page).map((line) => line.replace(/\s+/g, ' ').slice(0, 110)).join(' | ')}`,
        read.lostTick === 1200 && read.resumedTick === read.lostTick && read.backend === 'webgl' && read.result.finished === true && read.result.count === expected.count && read.result.ticks === expected.ticks,
      )
      await page.close()

      // The picture after the switch: held at 40 s, it is the picture a page that started on WebGL 2 draws there
      const [a, b, switched] = await Promise.all([open(`${base}?level=greenwood&pilot&seed=1&tier=full&at=40&webgl`), open(`${base}?level=greenwood&pilot&seed=1&tier=full&at=40&webgl`), open(`${base}?level=greenwood&pilot&seed=1&tier=full&at=40&lose=20`)])
      const [one, two, three] = [await a.shot(`${shots}lose-webgl-a.png`), await b.shot(`${shots}lose-webgl-b.png`), await switched.shot(`${shots}lose-switched.png`)]
      const after = await switched.attributes()
      const [floor, across] = [await chrome.compare(one, two), await chrome.compare(one, three)]
      row(
        'the picture held at 40 s after a loss at 20 s is the one a page that started on WebGL 2 draws there',
        'webgl',
        `the switched page: data-backend ${after.backend}, lost at tick ${after.lostTick}, resumed at ${after.resumedTick}, held at tick ${after.tick} on ${after.count}; the floor between two loads on WebGL 2: ${measured(floor)}; a WebGL 2 load against the switched one: ${measured(across)}`,
        after.backend === 'webgl' && after.lostTick === 1200 && after.resumedTick === 1200 && after.tick === 2400 && same(floor, across),
      )
      for (const each of [a, b, switched]) await each.close()

      const none = await open(`${base}?level=greenwood&pilot&seed=1&tier=full&lose=20&webgl`, finished)
      const plain = await none.attributes()
      row('on a page that started on WebGL 2 there is nothing to lose, and the run ends as ever', 'webgl', `data-lost-tick ${plain.lostTick ?? 'not set'}, data-backend ${plain.backend}, data-result ${JSON.stringify(plain.result)}; the console: ${said(none, 'no WebGPU device').join(' | ') || 'nothing of it'}`, plain.lostTick === undefined && plain.backend === 'webgl' && plain.result.count === expected.count && said(none, 'no WebGPU device').length === 1)
      await none.close()
    }

    if (parts.has('cycle')) {
      values.cycle = {}
      for (const [what, address] of [
        ['Greenwood drawn plain', `${base}?level=greenwood`],
        ['the made-up look', `${madeUp}?level=dressed`],
      ]) {
        for (const [backend, flag] of backends) {
          const page = await open(`${address}&pilot&seed=1&tier=full&at=20&cycle=20${flag}`, `${stage}?.dataset.cycle`)
          const read = await page.attributes()
          await sleep(500)
          const then = await page.attributes()
          values.cycle[`${what}-${backend}`] = { cycle: read.cycle, look: read.look, variant: then.variant, log: quiet(page) }
          row(
            `with ?cycle=20 on ${what}, the renderer holds what it held before`,
            backend,
            `data-cycle ${JSON.stringify(read.cycle)}; data-look ${then.look}, data-variant '${then.variant}', held at tick ${read.tick}; the console, the renderer's start aside: ${quiet(page).filter((line) => !line.includes('Rendering with')).map((line) => line.slice(0, 120)).join(' | ') || 'nothing'}`,
            read.backend === backend && read.cycle.cycles === 20 && read.cycle.before[0] > 0 && read.cycle.before[1] > 0 && read.cycle.before.join() === read.cycle.after.join() && then.look === (what === 'the made-up look' ? 'made-up' : 'plain') && then.variant === '',
          )
          await page.close()
        }
      }
    }

    if (parts.has('pictures')) {
      values.pictures = {}
      // One held moment on each backend, twice over for each backend's floor; then the two backends against
      // one another by the mean and the edge-aware share, against the larger floor
      const subjects = [
        ['Greenwood drawn plain, held at 20 s', `${base}?level=greenwood&pilot&seed=1&tier=full&at=20`, 'plain-20'],
        ['Greenwood drawn plain, held at 40 s', `${base}?level=greenwood&pilot&seed=1&tier=full&at=40`, 'plain-40'],
        ['the made-up look, held at 20 s', `${madeUp}?level=dressed&pilot&seed=1&tier=full&at=20`, 'made-up-20'],
        ['the made-up look, held at 43 s', `${madeUp}?level=dressed&pilot&seed=1&tier=full&at=43`, 'made-up-43'],
      ]
      for (const [what, address, name] of subjects) {
        const taken = {}
        await Promise.all(
          backends.flatMap(([backend, flag]) =>
            ['a', 'b'].map(async (pass) => {
              const page = await open(`${address}${flag}`)
              taken[`${backend}-${pass}`] = { picture: await page.shot(`${shots}${name}-${backend}-${pass}.png`), read: await page.attributes(), log: quiet(page).filter((line) => !line.includes('Rendering with')) }
              await page.close()
            }),
          ),
        )
        const floors = {}
        for (const [backend] of backends) floors[backend] = await chrome.compare(taken[`${backend}-a`].picture, taken[`${backend}-b`].picture)
        const floor = { mean: Math.max(floors.webgpu.mean, floors.webgl.mean), share: Math.max(floors.webgpu.share, floors.webgl.share), edge: Math.max(floors.webgpu.edge, floors.webgl.edge) }
        const across = await chrome.compare(taken['webgpu-a'].picture, taken['webgl-a'].picture)
        const [gpu, gl] = [taken['webgpu-a'].read, taken['webgl-a'].read]
        values.pictures[name] = { floors, across, webgpu: { tick: gpu.tick, look: gpu.look, plain: gpu.plain, draws: gpu.draws }, webgl: { tick: gl.tick, look: gl.look, plain: gl.plain, draws: gl.draws }, log: [...taken['webgpu-a'].log, ...taken['webgl-a'].log] }
        row(
          `the two backends draw the same picture with the pipeline on: ${what}`,
          'webgpu and webgl',
          `data-backend ${gpu.backend} and ${gl.backend}, tick ${gpu.tick} and ${gl.tick}, data-look ${gpu.look} and ${gl.look}; the floor on WebGPU: ${measured(floors.webgpu)}; on WebGL 2: ${measured(floors.webgl)}; one against the other: ${measured(across)}; draws ${JSON.stringify(gpu.draws)} and ${JSON.stringify(gl.draws)}; the console: ${values.pictures[name].log.map((line) => line.slice(0, 120)).join(' | ') || 'nothing'}`,
          gpu.backend === 'webgpu' && gl.backend === 'webgl' && gpu.tick === gl.tick && same(floor, across, true),
        )
      }

      // A node of the look's own, against the picture with it left out; and the tiers, which draw the first one,
      // two and all three of them
      for (const [backend, flag] of backends) {
        const at = `${madeUp}?level=dressed&pilot&seed=1&at=20${flag}`
        const full = load(`${shots}made-up-20-${backend}-a.png`)
        const floor = values.pictures['made-up-20'].floors[backend]
        for (const node of ['tint', 'far', 'spread']) {
          const page = await open(`${at}&tier=full&without=pipeline.${node}`)
          const [picture, read] = [await page.shot(`${shots}without-${node}-${backend}.png`), await page.attributes()]
          const across = await chrome.compare(full, picture)
          row(`the picture with the made-up look's node ${node} differs from the one with ?without=pipeline.${node}`, backend, `the floor: ${measured(floor)}; with against without: ${measured(across)}; data-plain names of the pipeline: ${JSON.stringify(read.plain.filter((name) => name.startsWith('pipeline.')))}`, read.backend === backend && differs(floor, across) && read.plain.includes(`pipeline.${node}`))
          await page.close()
        }
        // What a tier draws of them: at each tier under full, the picture with one of the look's nodes left out,
        // against the tier's own. Leaving out a node the tier draws changes the picture; leaving out one it does
        // not draw changes nothing
        const nodes = ['tint', 'far', 'spread']
        for (const tier of ['phone', 'mid']) {
          const pages = await Promise.all([open(`${at}&tier=${tier}`), open(`${at}&tier=${tier}`), ...nodes.map((node) => open(`${at}&tier=${tier}&without=pipeline.${node}`))])
          const pictures = []
          for (const [place, page] of pages.entries()) pictures.push(await page.shot(place === 1 ? undefined : `${shots}made-up-20-${tier}${place === 0 ? '' : `-without-${nodes[place - 2]}`}-${backend}.png`))
          const read = await pages[0].attributes()
          for (const page of pages) await page.close()
          const own = await chrome.compare(pictures[0], pictures[1])
          const without = []
          for (const [place] of nodes.entries()) without.push(await chrome.compare(pictures[0], pictures[place + 2]))
          const draws = qualityOf(tier).pipeline.nodes
          values.pictures[`${tier}-${backend}`] = { floor: own, without }
          row(
            `the ${tier} tier draws the first ${draws} of the look's three nodes`,
            backend,
            `data-tier ${read.tier}; the floor between two loads: ${measured(own)}; ${nodes.map((node, place) => `without ${node}: ${measured(without[place])}`).join('; ')}`,
            read.tier === tier && read.backend === backend && nodes.every((_node, place) => (place < draws ? differs(own, without[place]) : same(own, without[place]))),
          )
        }
      }
    }

    if (parts.has('glow')) {
      // The bars emit in the look's first variant and not in its second, and nothing else differs between the
      // two. The rows the nearest bar lies in are found as those where the two pictures differ most, and the
      // rows well over them are read: only a glow reaches there
      values.glow = {}
      for (const [backend, flag] of backends) {
        // Motion is stilled, so that no flash of the look's lies over the light that is read
        const at = `${madeUp}?level=dressed&pilot&seed=1&tier=full&motion=reduce&at=20${flag}`
        const [litPage, unlitPage, againPage] = await Promise.all([open(`${at}&variant=lit`), open(`${at}&variant=unlit`), open(`${at}&variant=lit`)])
        const [lit, unlit, again] = [await litPage.shot(`${shots}glow-lit-${backend}.png`), await unlitPage.shot(`${shots}glow-unlit-${backend}.png`), await againPage.shot()]
        const [litRead, unlitRead] = [await litPage.attributes(), await unlitPage.attributes()]
        for (const page of [litPage, unlitPage, againPage]) await page.close()
        // How much the two differ in each band of four rows, over the middle of the picture's upper part
        const [left, right, deep, band] = [480, 800, 300, 4]
        const profile = []
        for (let y = 0; y < deep; y += band) profile.push(round((await chrome.compare(lit, unlit, [left, y, right, y + band])).mean))
        const most = Math.max(...profile)
        const [first, last] = [profile.findIndex((mean) => mean > most / 2), profile.findLastIndex((mean) => mean > most / 2)]
        const over = [left, Math.max(0, first * band - 20), right, Math.max(band, first * band - 8)]
        const [halo, haloFloor, whole, floor] = [await chrome.compare(lit, unlit, over), await chrome.compare(lit, again, over), await chrome.compare(lit, unlit), await chrome.compare(lit, again)]
        const reach = profile.filter((mean) => mean > 4).length * band
        values.glow[backend] = { profile, rows: [first * band, (last + 1) * band], over, halo, haloFloor, whole, floor, variants: [litRead.variant, unlitRead.variant] }
        row(
          'the bars that emit glow past their own edges, and with nothing emitted nothing glows',
          backend,
          `data-variant ${litRead.variant} and ${unlitRead.variant}, held at tick ${litRead.tick}; between the two, in columns ${left} to ${right}: the rows that differ most are ${first * band} to ${(last + 1) * band}, by a mean of up to ${most}, and hold the nearest bar; the rows from 8 to 20 over them differ by a mean of ${round(halo.mean)}, against a floor there of ${round(haloFloor.mean)}; ${reach} of the top ${deep} rows differ by a mean over 4; over the whole picture: ${measured(whole)}, floor ${measured(floor)}`,
          litRead.variant === 'lit' && unlitRead.variant === 'unlit' && most > 40 && halo.mean > haloFloor.mean + 4 && reach > (last + 1 - first) * band + 16 && differs(floor, whole),
        )
      }
    }

    if (parts.has('sight')) {
      // With sight cut short, a bar that stands past where sight ends neither shows nor glows: the picture with
      // the bars emitting is the picture with them dark. Without the cut the two differ, by the bar and its glow
      values.sight = {}
      for (const [backend, flag] of backends) {
        // Motion is stilled, so that no flash of the look's brightens the dark that is read
        const at = `${madeUp}?level=dressed&pilot&seed=1&tier=full&motion=reduce&at=2${flag}`
        const pages = await Promise.all([open(`${at}&sight=25&variant=lit`), open(`${at}&sight=25&variant=lit`), open(`${at}&sight=25&variant=unlit`), open(`${at}&variant=lit`), open(`${at}&variant=unlit`)])
        const [cut, cutAgain, cutDark, uncut, uncutDark] = [await pages[0].shot(`${shots}sight-25-lit-${backend}.png`), await pages[1].shot(), await pages[2].shot(`${shots}sight-25-unlit-${backend}.png`), await pages[3].shot(`${shots}sight-none-lit-${backend}.png`), await pages[4].shot(`${shots}sight-none-unlit-${backend}.png`)]
        const read = await pages[0].attributes()
        for (const page of pages) await page.close()
        const [floor, dark, seen] = [await chrome.compare(cut, cutAgain), await chrome.compare(cut, cutDark), await chrome.compare(uncut, uncutDark)]
        values.sight[backend] = { sight: read.sight, tick: read.tick, floor, dark, seen }
        row(
          'nothing glows past the dark: with ?sight=25 the picture with the bars emitting is the picture with them dark',
          backend,
          `held at tick ${read.tick}, the mass at 20 along the strip and the nearest bar at ${bars[0]}; data-sight ${JSON.stringify(read.sight)}; with sight cut, emitting against dark: ${measured(dark)}, the floor between two loads: ${measured(floor)}; with sight uncut, emitting against dark: ${measured(seen)}`,
          read.backend === backend && read.sight[0] === 25 && same(floor, dark) && differs(floor, seen),
        )
      }
    }

    if (parts.has('flash')) {
      // The pilot's run under the made-up look, played here: every cue the look asks for a flash at is put to
      // a rule of this check's own, which says the most the page's must have let through and where one began
      const { asks, result } = asksOf(flashAsks)
      const one = heard(asks)
      // The tick the run stands at as the stage hears a cue some seconds in at which a flash begins, the one
      // before it having faded: the tick after the cue's own
      const whole = (one.began.find((tick, each) => tick > 300 && tick - one.began[each - 1] >= 20) ?? one.began.at(-1)) + 1
      values.flash = { asked: asks.length, began: one.began.length, most: one.most, held: whole, result: { count: result.count, ticks: result.ticks } }
      for (const [backend, flag] of backends) {
        const [page, stilled] = await Promise.all([fromRetry(`?level=dressed&pilot&seed=1&tier=full${flag}`, finished), fromRetry(`?level=dressed&pilot&seed=1&tier=full&motion=reduce${flag}`, finished)])
        const [read, still] = [await page.attributes(), await stilled.attributes()]
        values.flash[backend] = { flashes: read.flashes, shake: read.shake, result: read.result, stilled: { flashes: still.flashes, shake: still.shake, result: still.result } }
        row(
          "over a pilot's run in the made-up look, which asks for a flash at every shot, hit, kill and gate, data-flashes reads at most three",
          backend,
          `the rules here: ${asks.length} flashes asked for over ${result.ticks} ticks, ${one.began.length} let through, the most in one second ${one.most}; the page: data-flashes ${read.flashes}, data-shake ${read.shake}, data-look ${read.look}, data-result ${JSON.stringify(read.result)}`,
          read.backend === backend && read.look === 'made-up' && read.flashes === one.most && read.flashes <= flashNumbers.aSecond && read.flashes >= 1 && read.result.count === result.count && asks.length > one.began.length,
        )
        row('with ?motion=reduce, data-flashes and data-shake both read 0', backend, `data-flashes ${still.flashes}, data-shake ${still.shake}, data-result ${JSON.stringify(still.result)}; without it data-shake read ${read.shake}`, still.flashes === 0 && still.shake === 0 && still.result.count === result.count && read.shake > 0)
        await page.close()
        await stilled.close()

        // The flash in the picture: held at the tick one begins, the picture is brighter than at the same tick
        // with motion stilled, by what the rule allows there
        const query = `?level=dressed&pilot&seed=1&tier=full&at=${whole / 60}${flag}`
        const [flashPage, againPage, stillPage] = await Promise.all([fromRetry(query, held), fromRetry(query, held), fromRetry(`${query}&motion=reduce`, held)])
        const [flashed, again, calm] = [await flashPage.shot(`${shots}flash-${backend}.png`), await againPage.shot(), await stillPage.shot(`${shots}flash-stilled-${backend}.png`)]
        const tick = (await flashPage.attributes()).tick
        for (const each of [flashPage, againPage, stillPage]) await each.close()
        const [floor, across, lit, dim] = [await chrome.compare(flashed, again), await chrome.compare(flashed, calm), await bright(flashed), await bright(calm)]
        values.flash[backend].picture = { tick, floor, across, bright: lit, calm: dim }
        row(
          'held at the tick a flash is first drawn, the picture is brighter than with motion stilled',
          backend,
          `held at tick ${tick}, where the stage hears the cue of the tick before and a flash of the whole picture begins, which the rule lets through at ${flashNumbers.dim} of what was asked and allows ${round(heard(asks, whole).level)} there; the picture's mean ${round(lit, 1)} of 255, and ${round(dim, 1)} with ?motion=reduce; the floor: ${measured(floor)}; one against the other: ${measured(across)}`,
          tick === whole && differs(floor, across) && lit > dim + 20,
        )
      }
    }

    if (parts.has('rule')) {
      // The stage keeps its flash rule while the run and the motion setting are the same, so that what it takes
      // up in play forgets no flash. The asks of the pilot's run are played here, to one rule and to a rule made
      // anew at the tick of what the page took up, and the page is read against the two
      const dense = asksOf(flashAsks)
      const gates = asksOf(gateAsks)
      const one = heard(dense.asks)
      const beginsFrom = (tick) => one.began.find((each) => each >= tick)
      // The ticks two runs are held at: three ticks after the cue of a flash, where it has a fifth of its fall
      // behind it; and the tick after another's cue, where the stage first draws it
      const fading = beginsFrom(1500) + 3
      const peak = beginsFrom(2200) + 1
      const lastGate = gates.asks.at(-1)[0]
      const media = (page, value) => page.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] })
      const fine = (found) => `mean ${round(found.mean)}, share ${round(found.share, 5)}`
      values.rule = { asked: dense.asks.length, began: one.began.length, most: one.most, fading, peak, gates: gates.asks.map(([tick]) => tick) }
      for (const [backend, flag] of backends) {
        const found = (values.rule[backend] = {})

        // A flash still fading as the stage takes something up goes on fading. The run is held three ticks into a
        // flash, and there the frames are slowed until the governor steps down a tier, which the stage takes up
        {
          const query = `?level=dressed&pilot&seed=1&at=${fading / 60}${flag}`
          const page = await fromRetry(query, held)
          const before = await page.attributes()
          const stepped = await stepDown(page, 'mid')
          await sleep(500)
          const [after, read] = [await page.shot(`${shots}rule-fading-${backend}.png`), await page.attributes()]
          await page.close()
          const [a, b, still] = await Promise.all([fromRetry(`${query}&tier=mid`, held), fromRetry(`${query}&tier=mid`, held), fromRetry(`${query}&tier=mid&motion=reduce`, held)])
          const [same1, same2, calm] = [await a.shot(`${shots}rule-fading-untouched-${backend}.png`), await b.shot(), await still.shot(`${shots}rule-fading-stilled-${backend}.png`)]
          for (const each of [a, b, still]) await each.close()
          const [floor, across, flash] = [await chrome.compare(same1, same2), await chrome.compare(after, same1), await chrome.compare(same1, calm)]
          const level = heard(dense.asks, fading).level
          found.fading = { tick: read.tick, before: before.tier, after: read.tier, stepped, floor, across, flash, level }
          row(
            'a flash still fading as the stage takes up a step of the tier goes on fading',
            backend,
            `held at tick ${read.tick}, three ticks into a flash, where the rule allows ${round(level)}; data-tier ${before.tier}, then frames slowed until the governor stepped: ${stepped.line.replace(/^info: /, '')}; data-tier ${read.tier}; the picture after the step against one held there at the mid tier from the start, with nothing taken up in play: ${fine(across)}, the floor between two such: ${fine(floor)}; that picture against the same with motion stilled, which is the flash itself: ${fine(flash)}`,
            read.tick === fading && before.tier === 'full' && read.tier === 'mid' && stepped.tick === fading && floor.mean <= 1 && across.mean <= floor.mean + 1 && flash.mean > floor.mean + 4,
          )
        }

        // A flash asked for inside the rule's window of one let through just before the stage takes something up
        // is not let through. The frames are slowed in play until the governor steps, the run goes on to a hold,
        // and the picture there is the one a run draws that took nothing up in play. With a rule made anew at
        // the step the flashes after it would fall at other ticks, which shows at the hold
        for (let attempt = 1; attempt <= 3; attempt++) {
          const query = `?level=dressed&pilot&seed=1&at=${peak / 60}${flag}`
          const page = await fromRetry(query, null)
          await sleep(25000)
          const stepped = await stepDown(page, 'mid')
          await page.until(held, 60000)
          const [after, read] = [await page.shot(`${shots}rule-window-${backend}.png`), await page.attributes()]
          await page.close()
          const [a, b] = await Promise.all([fromRetry(`${query}&tier=mid`, held), fromRetry(`${query}&tier=mid`, held)])
          const [same1, same2] = [await a.shot(`${shots}rule-window-untouched-${backend}.png`), await b.shot()]
          for (const each of [a, b]) await each.close()
          const [floor, across] = [await chrome.compare(same1, same2), await chrome.compare(after, same1)]
          const [kept, anew] = [heard(dense.asks, peak), heard(dense.asks, peak, [stepped.tick])]
          // The cue of the flash let through last before the step, and of the first asked for after it
          const last = one.began.findLast((tick) => tick < stepped.tick)
          const next = dense.asks.find(([tick]) => tick >= stepped.tick)?.[0]
          const inside = next - last < flashNumbers.ticksASecond / flashNumbers.aSecond
          const shows = Math.abs(kept.level - anew.level) >= 0.06
          found.window = { attempt, tick: read.tick, tier: read.tier, flashes: read.flashes, stepped, last, next, kept: { level: kept.level, most: kept.most }, anew: { level: anew.level, most: anew.most }, floor, across }
          if (!(inside && shows) && attempt < 3) continue
          row(
            "a flash asked for inside the rule's window of one let through just before a step of the tier is not let through",
            backend,
            `frames slowed 25 s into the run until the governor stepped: ${stepped.line.replace(/^info: /, '')}; the last flash let through before it was asked for at the cue of tick ${last} and the next at the cue of tick ${next}, ${inside ? 'inside' : 'outside'} the rule's window; held at tick ${read.tick}, data-tier ${read.tier}, data-flashes ${read.flashes}; there one rule over the whole run allows ${round(kept.level)}, and a rule made anew at the step would allow ${round(anew.level)}; the picture against one held there at the mid tier from the start: ${fine(across)}, the floor between two such: ${fine(floor)}; load ${attempt} of at most 3`,
            !(inside && shows) ? null : read.tick === peak && read.tier === 'mid' && stepped.tick < peak && read.flashes === kept.most && floor.mean <= 1 && across.mean <= floor.mean + 1,
          )
          break
        }

        // data-flashes does not start again from 0. Under a look that asks for a flash at the gates alone the
        // frames are slowed once the last gate is passed, the governor steps, and the run goes on to its result
        {
          const page = await fromRetry(`?level=gated&pilot&seed=1${flag}`, null, { look: 'gated' })
          await sleep(((lastGate + 150) / 60) * 1000)
          const stepped = await stepDown(page, 'mid')
          await page.until(finished, 60000)
          const read = await page.attributes()
          await page.close()
          const [kept, anew] = [heard(gates.asks), heard(gates.asks, Infinity, [stepped.tick])]
          found.count = { stepped, flashes: read.flashes, tier: read.tier, result: read.result, kept: kept.most, anew: anew.most }
          row(
            'data-flashes does not start again from 0 at a step of the tier',
            backend,
            `under a look that asks for a flash at the gates alone, at ticks ${gates.asks.map(([tick]) => tick).join(', ')}; frames slowed after the last until the governor stepped: ${stepped.line.replace(/^info: /, '')}; at the run's end data-tier ${read.tier}, data-flashes ${read.flashes}, data-result ${JSON.stringify(read.result)}; one rule over the whole run counts ${kept.most}, and a rule made anew at the step would count ${anew.most}`,
            stepped.tick > lastGate ? read.tier === 'mid' && read.flashes === kept.most && kept.most > anew.most && read.result.count === gates.result.count : null,
          )
        }

        // A new run starts a new rule. A run is played for fourteen seconds, to well past the ticks read next, and
        // tried again; five seconds into the new run the picture is taken twelve times over, and a flash shows as
        // a picture much brighter than the one before it. A rule kept from the run before would let nothing
        // through there, its last flash having begun at a later tick
        {
          const sampled = async (page) => {
            const pictures = []
            for (let each = 0; each < 12; each++) pictures.push(await page.shot())
            const means = []
            for (const picture of pictures) means.push(round(await bright(picture), 1))
            return means
          }
          const page = await fromRetry(`?level=dressed&pilot&seed=1&tier=full${flag}`, null)
          await sleep(14000)
          await retry(page)
          await sleep(5000)
          const means = await sampled(page)
          await page.close()
          const calm = await fromRetry(`?level=dressed&pilot&seed=1&tier=full&motion=reduce${flag}`, null)
          await sleep(5000)
          const still = await sampled(calm)
          await calm.close()
          // The most one picture is brighter than the one taken before it
          const rise = (taken) => Math.max(...taken.slice(1).map((mean, each) => mean - taken[each]))
          const [jump, flat] = [rise(means), rise(still)]
          found.retry = { means, still, jump, flat }
          row(
            'a new run, as Retry makes one, starts a new rule',
            backend,
            `a run played for 14 s, in which flashes began up to about tick ${one.began.findLast((tick) => tick <= 840)}, then Retry; 5 s into the new run, the mean of twelve pictures taken one after another: ${means.join(', ')}, the most one is brighter than the one before it ${round(jump, 1)}; the same with motion stilled: ${still.join(', ')}, ${round(flat, 1)}`,
            jump > flat + 20,
          )
        }

        // A change of the motion setting starts a new rule, either way: the system's own setting is changed six
        // seconds into a run that is held at fifteen
        {
          const query = `?level=dressed&pilot&seed=1&tier=full&at=15${flag}`
          const [stilled, freed] = await Promise.all([fromRetry(query, null), fromRetry(query, null, { before: (page) => media(page, 'reduce') })])
          await sleep(6000)
          await media(stilled, 'reduce')
          await media(freed, 'no-preference')
          await Promise.all([stilled.until(held, 60000), freed.until(held, 60000)])
          const [still, free] = [await stilled.attributes(), await freed.attributes()]
          await stilled.close()
          await freed.close()
          const by = (tick) => heard(dense.asks, tick).most
          found.motion = { stilled: { tick: still.tick, flashes: still.flashes, shake: still.shake }, freed: { tick: free.tick, flashes: free.flashes } }
          row('motion stilled in play starts a new rule, which lets nothing through', backend, `the system's setting changed to less motion 6 s into a run, by when one rule has let through ${by(300)} in a second; held at tick ${still.tick}: data-flashes ${still.flashes}, where one rule over the whole run counts ${by(900)}`, still.tick === 900 && still.flashes === 0 && by(300) > 0)
          row('motion freed in play starts a new rule, which lets flashes through', backend, `a run begun with the system asking for less motion, and the setting lifted 6 s in; held at tick ${free.tick}: data-flashes ${free.flashes}`, free.tick === 900 && free.flashes >= 1 && free.flashes <= flashNumbers.aSecond)
        }
      }
    }

    if (parts.has('timing')) {
      // One tab at a time. A busy load burns 8 ms at the start of every frame, which the read-out counts and
      // is taken off here; the stand-in for a phone is the phone tier with the CPU throttled four times
      values.timing = {}
      const timed = async (query, throttle = 0) => {
        const page = await chrome.page()
        if (throttle) await page.throttle(throttle)
        await page.goto(`${base}${query}`, stage)
        await page.until(finished, 400000)
        const read = await page.attributes()
        await page.close()
        return { frame: read.frameMs, step: read.stepMs, count: read.result.count, tier: read.tier, backend: read.backend }
      }
      const expected = played(true).result.count
      for (const [backend, flag] of backends) {
        for (const tier of tiers) {
          const busy = await timed(`?level=greenwood&pilot&seed=1&tier=${tier}&load=8${flag}`)
          const throttled = await timed(`?level=greenwood&pilot&seed=1&tier=${tier}${flag}`, 4)
          const mean = round(busy.frame[0] - 8)
          const phone = round(Math.max(throttled.frame[0], 4 * mean))
          values.timing[`${backend}-${tier}`] = { busy, throttled, mean, standIn: phone }
          row(
            `the frame over a pilot's run of Greenwood at the ${tier} tier`,
            backend,
            `busy, 8 ms burnt in every frame: data-frame-ms ${JSON.stringify(busy.frame)}, less the burn a mean of ${mean} ms and a worst of ${round(busy.frame[1] - 8)}; data-step-ms ${JSON.stringify(busy.step)}; CPU throttled 4 times: data-frame-ms ${JSON.stringify(throttled.frame)}, data-step-ms ${JSON.stringify(throttled.step)}; against the stand-in, the larger of the throttled mean and four times the busy one: ${phone} ms, and a worst frame of ${throttled.frame[1]} ms; counts ${busy.count} and ${throttled.count}`,
            tier === 'phone' ? busy.tier === tier && busy.backend === backend && busy.count === expected && throttled.count === expected && phone < 16.7 && throttled.frame[1] < 33 : busy.tier === tier && busy.backend === backend && busy.count === expected && throttled.count === expected ? null : false,
          )
        }
      }
    }
  } finally {
    await chrome.close()
  }
}

// ───── The browser's GPU process, ended ─────

async function crash() {
  const expected = played(true).result
  const chrome = await launch({ port: 9356, width: 1280, height: 720 })
  try {
    const page = await chrome.page()
    await page.goto(`${base}?level=greenwood&pilot&seed=1&tier=full`, `${stage}?.dataset.backend`)
    const started = (await page.attributes()).backend
    await sleep(20000)
    let refused = null
    try {
      await chrome.send('Browser.crashGpuProcess')
    } catch (error) {
      refused = error instanceof Error ? error.message : String(error)
    }
    if (refused === null) {
      await page.until(`${stage}?.dataset.result`, 180000).catch(() => {})
    }
    const read = await page.attributes()
    await page.shot(`${shots}crash-end.png`).catch(() => {})
    const tries = said(page, 'WebGL 2 could not start').length
    values.crash = { started, refused, lost: read?.lostTick, resumed: read?.resumedTick, backend: read?.backend, result: read?.result, tries, failed: page.failed, log: quiet(page) }
    const log = quiet(page).map((line) => line.replace(/\s+/g, ' ').slice(0, 130)).join(' | ')
    if (refused !== null) row("the browser's GPU process is ended through the debugging port during a pilot's run", 'webgpu', `headless Chrome refused: ${refused}`, null)
    else
      row(
        "the browser's GPU process is ended through the debugging port some 20 s into a pilot's run, which goes on from the same tick on WebGL 2 and ends on the count the tests report",
        'webgpu, then webgl',
        `started on ${started}; data-lost-tick ${read.lostTick ?? 'not set'}, data-resumed-tick ${read.resumedTick ?? 'not set'}; data-backend at the end ${read.backend}; data-result ${JSON.stringify(read.result ?? null)}, the rules here ${expected.count} in ${expected.ticks} ticks; the fallback's start was tried again ${tries} times; the console: ${log || 'nothing'}`,
        started === 'webgpu' && read.lostTick > 0 && read.resumedTick === read.lostTick && read.backend === 'webgl' && read.result?.finished === true && read.result.count === expected.count && read.result.ticks === expected.ticks,
      )
  } finally {
    await chrome.close()
  }
}

try {
  if (parts.has('step')) await step()
  if (all.some((part) => part !== 'step' && part !== 'crash' && parts.has(part))) await live()
  if (parts.has('crash')) await crash()
} finally {
  if (needsPage) rmSync(pageFolder, { recursive: true, force: true })
}
const suffix = given.length > 0 ? `-${[...narrowed, ...parts].join('-')}` : ''
writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
exit(failed ? 1 : 0)
