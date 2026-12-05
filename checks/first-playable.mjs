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
import { createRun, emptyProgress, playThrough, startOf, tickLength } from '../src/core/index.ts'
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

// Two pictures, read against a floor: the same, different, or neither
function judge(found, floor) {
  const share = floor.edge === undefined ? found.share : found.edge
  if (found.mean <= floor.mean + 1 && share <= floor.share + 0.001) return 'same'
  if (found.mean > floor.mean + 4 || share > floor.share + 0.01) return 'differ'
  return 'unsettled'
}
const said = (found) => `mean ${round(found.mean)}, share plain ${round(found.share, 5)}, edge-aware ${round(found.edge, 5)}`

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
      { name: 'drag a width to the left', at: 1.5, ends: 'left', during: async (page) => (await ready(page), await page.drag(right, mid, left, mid, 250)) },
      { name: 'drag a width left, then a width right', at: 3.5, ends: 'right', during: async (page) => (await ready(page), await page.drag(right, mid, left, mid, 250), await sleep(1200), await page.drag(left, mid, right, mid, 250)) },
      { name: 'hold the left key', at: 1.5, ends: 'left', during: async (page) => (await ready(page), await page.hold('ArrowLeft', 600)) },
      { name: 'hold the left key, then the right', at: 3.5, ends: 'right', during: async (page) => (await ready(page), await page.hold('ArrowLeft', 600), await sleep(600), await page.hold('ArrowRight', 1000)) },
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
      const cross = await chrome.find(one.picture, [255, 0, 255], 40)
      crosses.push(cross)
      values[`turn-${name}`] = { read: one.read, cross }
      row(`rig at a hold ${name} the turn (tick ${one.read.tick})`, 'webgpu', `data-rig ${JSON.stringify(one.read.rig)}; the cross's centroid at row ${cross.count ? round(cross.centroid[1], 1) : 'none'}`, Math.abs(one.read.rig.yaw) < 1e-6 && one.read.rig.fastest <= 30)
    }
    row('the cross after the turn stands higher than before it', 'webgpu', `rows ${round(crosses[0].centroid[1], 1)} before, ${round(crosses[2].centroid[1], 1)} after; road in view ahead after the turn ${seen[2].read.rig.ahead} seconds`, crosses[2].centroid[1] < crosses[0].centroid[1])

    const steered = await pool([
      visit('level=greenwood&seed=1&mass=200&at=45', {}),
      // Unsteered, the count is 551 from the last loss on the middle line at 36 seconds; the drag comes after the
      // turn, at 40, and before the hold
      visit('level=greenwood&seed=1&mass=200&at=45', { during: (page) => page.until('document.querySelector(".count")?.textContent === "551"', 60000).then(() => sleep(6000)).then(() => page.drag(899, 300, 0, 300, 250)) }),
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
    // under src/, by layer, and every function there. Then eight seconds sampling every allocation, so that a
    // sample's size is the size of what was made: a number the engine boxed is twelve bytes
    const layer = (url) => (/\/src\/core\/rules\//.test(url) ? 'rules' : /\/src\/core\/render\//.test(url) ? 'render' : /\/src\/core\/(shell|input)\//.test(url) ? 'shell' : /\/src\//.test(url) ? 'other src' : null)
    for (const [backend, flag] of backends) {
      const page = pages[0] ?? (pages.push(await chrome.page()), pages[0])
      for (const [seconds, interval] of [
        [30, 1024],
        [8, 1],
      ]) {
        await page.goto(`${base}?level=greenwood&pilot&seed=1${flag}`, 'document.querySelector(".count") && !document.querySelector(".count").hidden')
        await sleep(1000)
        const samples = await page.heap(seconds, interval)
        const ticks = seconds * 60
        const sums = {}
        const odd = new Map()
        const named = new Map()
        for (const sample of samples) {
          const where = layer(sample.url)
          if (!where) continue
          sums[where] = (sums[where] ?? 0) + sample.size
          const key = `${sample.name} ${sample.url.replace('/src/core/', '')}:${sample.line}`
          named.set(key, (named.get(key) ?? 0) + sample.size)
          if (interval === 1 && sample.size !== 12) odd.set(`${sample.size} bytes in ${key}`, (odd.get(`${sample.size} bytes in ${key}`) ?? 0) + 1)
        }
        const perTick = Object.fromEntries(Object.entries(sums).map(([where, bytes]) => [where, round(bytes / ticks, 1)]))
        values[`heap-${backend}-${seconds}`] = { perTick, named: [...named.entries()].sort((a, b) => b[1] - a[1]).map(([key, bytes]) => [key, round(bytes / ticks, 1)]), odd: [...odd.entries()] }
        if (interval === 1) row(`heap: every allocation for ${seconds} s of a pilot run`, backend, `bytes a tick under src/ ${JSON.stringify(perTick)}; samples under src/ other than twelve bytes: ${[...odd.entries()].map(([key, n]) => `${n} of ${key}`).join('; ') || 'none'}`, odd.size === 0)
        else row(`heap: ${seconds} s of a pilot run, a sample each ${interval} bytes`, backend, `bytes a tick under src/ ${JSON.stringify(perTick)}; functions: ${values[`heap-${backend}-${seconds}`].named.map(([key, bytes]) => `${key} ${bytes}`).join('; ') || 'none'}`, null)
      }
    }
  }
} finally {
  // Named for the parts run, so that a run of some parts keeps what a run of the others wrote
  const named = [...parts].join('-')
  writeFileSync(`${shots}table-${named}.md`, `| Check | Backend | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
  writeFileSync(`${shots}values-${named}.json`, JSON.stringify(values, (key, value) => (key === 'picture' ? undefined : value), 1))
  await chrome.close()
}
