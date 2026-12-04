// The live checks' driver: headless Chrome over its debugging port, with no package, only Node's own fetch and
// WebSocket. It loads an address, presses, drags and holds keys, reads the page's data- attributes, takes
// screenshots and compares two. Pictures are measured inside a blank page of the same Chrome, on a canvas, so no
// PNG is decoded here.
//
// As a module it gives launch(), whose pages do all of that; each set of checks is a file beside this one. Run
// from the command line it does one thing at a time:
//
//   node checks/drive.mjs read <address> [step ...]       the page's data- attributes after the steps
//   node checks/drive.mjs shot <address> <file> [step ...] a screenshot after the steps, and the attributes
//   node checks/drive.mjs compare <a.png> <b.png> [x0,y0,x1,y1]
//
// An address that begins with ? is taken on the base, http://localhost:5300/ unless DRIVE_BASE says otherwise.
// A step is one of: until:<attribute>, which waits for the wrapper's data-<attribute> to be set; sleep:<ms>;
// press:<x>,<y>; drag:<x0>,<y0>,<x1>,<y1>,<ms>; key:<key>,<ms>, which holds a key such as ArrowLeft; and
// shot:<file>. Where no until: step is given, the page is read once its run holds or has a result.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { argv, env, exit } from 'node:process'
import { pathToFileURL } from 'node:url'

const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
export const round = (value, places = 3) => Math.round(value * 10 ** places) / 10 ** places
// A saved screenshot, as the base64 the page's measures take
export const load = (path) => readFileSync(path).toString('base64')

// The keys a step may hold, with what Chrome needs to make the events a page hears
const keyCodes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, KeyA: 65, KeyD: 68, KeyS: 83, KeyW: 87, Escape: 27, KeyP: 80 }

// What the bench page measures pictures with: their pixels drawn to a canvas and read back
const bench = `
  window.pixels = async (png) => {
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
  // The mean difference per channel, 0 to 255, and the share of pixels that differ by more than 24 on any
  // channel, over the whole picture or over a box of it. The share is given in two forms. The plain one counts
  // every such pixel. The edge-aware one, which a comparison of two backends is read by, counts such a pixel
  // only where, on some channel, its value in one picture lies more than 24 outside the range the other picture
  // spans over the three by three pixels around its place, read both ways: two backends that resolve a
  // part-covered pixel on an outline differently are then not told apart, and an outline a pixel off still shows
  // in the mean
  window.compare = async (a, b, box) => {
    const [one, two] = [await pixels(a), await pixels(b)]
    if (one.width !== two.width || one.height !== two.height) return { mean: 255, share: 1, edge: 1, sizes: [one.width, one.height, two.width, two.height] }
    const [x0, y0, x1, y1] = box ?? [0, 0, one.width, one.height]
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
    let sum = 0
    let differ = 0
    let edge = 0
    let count = 0
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const at = (y * width + x) * 4
        let worst = 0
        for (let c = 0; c < 3; c++) {
          const d = Math.abs(one.data[at + c] - two.data[at + c])
          sum += d
          if (d > worst) worst = d
        }
        if (worst > 24) {
          differ++
          if (outside(one, two, x, y) || outside(two, one, x, y)) edge++
        }
        count++
      }
    }
    return { mean: sum / (count * 3), share: differ / count, edge: edge / count }
  }
  // The mean of a picture's rows from one row up to another, 0 to 255, and its brightest value
  window.rows = async (a, from, to) => {
    const one = await pixels(a)
    let sum = 0
    let count = 0
    let top = 0
    for (let y = Math.max(0, from); y < Math.min(one.height, to); y++) {
      for (let x = 0; x < one.width; x++) {
        const at = (y * one.width + x) * 4
        for (let c = 0; c < 3; c++) {
          sum += one.data[at + c]
          if (one.data[at + c] > top) top = one.data[at + c]
        }
        count += 3
      }
    }
    return { mean: count ? sum / count : 0, top, width: one.width, height: one.height }
  }
  // Where the pixels near a colour are, over the whole picture or a box of it: how many, the box that holds
  // them, and their centroid
  window.find = async (a, colour, within, box) => {
    const one = await pixels(a)
    const [bx0, by0, bx1, by1] = box ?? [0, 0, one.width, one.height]
    let count = 0
    let x0 = 1e9
    let y0 = 1e9
    let x1 = -1
    let y1 = -1
    let sx = 0
    let sy = 0
    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) {
        const at = (y * one.width + x) * 4
        if (Math.abs(one.data[at] - colour[0]) > within || Math.abs(one.data[at + 1] - colour[1]) > within || Math.abs(one.data[at + 2] - colour[2]) > within) continue
        count++
        sx += x
        sy += y
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
    return count ? { count, box: [x0, y0, x1, y1], centroid: [sx / count, sy / count] } : { count: 0 }
  }
`

// Starts Chrome, headless with WebGPU unless headed is asked for, and gives what drives it. Its profile is a
// folder of its own, cleared first, so that nothing a page saved is read back by the next run
export async function launch({ port = 9333, profile = join(tmpdir(), `spacetime-drive-${port}`), width = 900, height = 600, flags = [], headed = false } = {}) {
  rmSync(profile, { recursive: true, force: true })
  mkdirSync(profile, { recursive: true })
  const args = [
    ...(headed ? ['--window-position=-2400,-2400'] : ['--headless=new']),
    '--enable-unsafe-webgpu',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--force-device-scale-factor=1',
    '--force-color-profile=srgb',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    ...flags,
    'about:blank',
  ]
  const child = spawn(chromePath, args, { stdio: 'ignore' })
  let version = null
  for (let tries = 0; tries < 100 && !version; tries++) {
    await sleep(100)
    try {
      version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()
    } catch {
      version = null
    }
  }
  if (!version) {
    child.kill('SIGKILL')
    throw new Error('Chrome did not open its debugging port')
  }
  const socket = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((done, fail) => {
    socket.addEventListener('open', done, { once: true })
    socket.addEventListener('error', fail, { once: true })
  })
  let next = 1
  const waiting = new Map()
  const listeners = new Set()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && waiting.has(message.id)) {
      const { done, fail } = waiting.get(message.id)
      waiting.delete(message.id)
      if (message.error) fail(new Error(`${message.error.message} ${message.error.data ?? ''}`))
      else done(message.result)
    } else for (const listener of listeners) listener(message)
  })
  const send = (method, params = {}, sessionId) =>
    new Promise((done, fail) => {
      const id = next++
      waiting.set(id, { done, fail })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })

  // A page of its own: a tab, with what the page logs and every request that failed kept as it goes
  async function page() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const call = (method, params) => send(method, params, sessionId)
    const log = []
    const failed = []
    const requests = new Map()
    listeners.add((message) => {
      if (message.sessionId !== sessionId) return
      const params = message.params
      if (message.method === 'Runtime.consoleAPICalled') log.push(`${params.type}: ${params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ')}`)
      if (message.method === 'Runtime.exceptionThrown') log.push(`exception: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`)
      if (message.method === 'Log.entryAdded') log.push(`log ${params.entry.level}: ${params.entry.text}`)
      if (message.method === 'Network.requestWillBeSent') requests.set(params.requestId, params.request.url)
      if (message.method === 'Network.responseReceived' && params.response.status >= 400) failed.push(`${params.response.status} ${params.response.url}`)
      if (message.method === 'Network.loadingFailed' && !params.canceled) failed.push(`${params.errorText} ${requests.get(params.requestId) ?? params.requestId}`)
    })
    await call('Page.enable')
    await call('Runtime.enable')
    await call('Log.enable')
    await call('Network.enable')
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    // Every tab thinks it has the focus, so that tabs driven side by side keep their keys and their frames
    await call('Emulation.setFocusEmulationEnabled', { enabled: true })
    const evaluate = async (expression, awaitPromise = true) => {
      const result = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true })
      if (result.exceptionDetails) throw new Error(`In the page: ${result.exceptionDetails.exception?.description ?? result.exceptionDetails.text}`)
      return result.result.value
    }
    const mouse = (type, x, y, buttons) => call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' })
    const self = {
      call,
      log,
      failed,
      evaluate,
      async size(w, h) {
        await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
      },
      // Loads an address and waits until an expression is true in the page
      async goto(url, until = 'document.readyState === "complete"', timeout = 30000) {
        log.length = 0
        failed.length = 0
        requests.clear()
        await call('Page.navigate', { url })
        await self.until(until, timeout)
      },
      async until(expression, timeout = 30000) {
        const start = Date.now()
        for (;;) {
          let value = false
          try {
            value = await evaluate(`Boolean(${expression})`, false)
          } catch {
            value = false
          }
          if (value) return
          if (Date.now() - start > timeout) throw new Error(`Timed out waiting for ${expression}\n${log.join('\n')}`)
          await sleep(50)
        }
      },
      // Waits until the stage's wrapper has a data- attribute set, to something
      attribute(name, timeout = 90000) {
        return self.until(`document.querySelector('#stage')?.dataset[${JSON.stringify(name.replace(/-([a-z])/g, (_, c) => c.toUpperCase()))}]`, timeout)
      },
      // Every data- attribute of the stage's wrapper, as an object, each value read as JSON where it is JSON
      async attributes(selector = '#stage') {
        const raw = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return e ? { ...e.dataset } : null })()`)
        if (!raw) return null
        const read = {}
        for (const [name, value] of Object.entries(raw)) {
          try {
            read[name] = value === '' ? value : JSON.parse(value)
          } catch {
            read[name] = value
          }
        }
        return read
      },
      // A press and let go at a point of the page
      async press(x, y) {
        await mouse('mousePressed', x, y, 1)
        await mouse('mouseReleased', x, y, 0)
      },
      // A drag from one point to another, over some milliseconds, in even moves
      async drag(x0, y0, x1, y1, ms = 300, moves = 20) {
        await mouse('mouseMoved', x0, y0, 0)
        await mouse('mousePressed', x0, y0, 1)
        for (let move = 1; move <= moves; move++) {
          await sleep(ms / moves)
          await mouse('mouseMoved', x0 + ((x1 - x0) * move) / moves, y0 + ((y1 - y0) * move) / moves, 1)
        }
        await mouse('mouseReleased', x1, y1, 0)
      },
      // A key held down for some milliseconds, then let go
      async hold(key, ms) {
        const code = keyCodes[key]
        if (code === undefined) throw new Error(`No key ${key}`)
        const named = key.startsWith('Key') ? key.slice(3).toLowerCase() : key
        await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: named, code: key, windowsVirtualKeyCode: code })
        await sleep(ms)
        await call('Input.dispatchKeyEvent', { type: 'keyUp', key: named, code: key, windowsVirtualKeyCode: code })
      },
      // A screenshot, saved where asked, and given back as base64
      async shot(path) {
        const { data } = await call('Page.captureScreenshot', { format: 'png' })
        if (path) {
          mkdirSync(dirname(path), { recursive: true })
          writeFileSync(path, Buffer.from(data, 'base64'))
        }
        return data
      },
      // A sampling heap profile over some seconds, every sample kept, those since collected too, so that a
      // frame's garbage is seen: each sample's size and the function, file and line that made it
      async heap(seconds, interval = 1024) {
        await call('HeapProfiler.enable')
        await call('HeapProfiler.startSampling', { samplingInterval: interval, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
        await sleep(seconds * 1000)
        const taken = (await call('HeapProfiler.stopSampling')).profile
        const nodes = new Map()
        const walk = (node) => {
          nodes.set(node.id, { name: node.callFrame.functionName || '(anonymous)', url: node.callFrame.url.replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, ''), line: node.callFrame.lineNumber + 1 })
          for (const below of node.children) walk(below)
        }
        walk(taken.head)
        return taken.samples.map((sample) => ({ size: sample.size, ...nodes.get(sample.nodeId) }))
      },
      // CPU throttled this many times, to stand in for a phone
      async throttle(rate) {
        await call('Emulation.setCPUThrottlingRate', { rate })
      },
      async close() {
        await send('Target.closeTarget', { targetId })
      },
    }
    return self
  }

  const measuring = await page()
  await measuring.evaluate(bench)
  const measure = (name, ...given) => measuring.evaluate(`${name}(${given.map((one) => JSON.stringify(one ?? null)).join(',')})`)

  return {
    version,
    send,
    page,
    pid: child.pid,
    // Two pictures, as base64: the mean difference, and the share of pixels that differ, plain and edge-aware
    compare: (a, b, box) => measure('compare', a, b, box),
    rows: (a, from, to) => measure('rows', a, from, to),
    find: (a, colour, within = 60, box) => measure('find', a, colour, within, box),
    async close() {
      try {
        await send('Browser.close')
      } catch {
        // Closed already
      }
      await sleep(300)
      child.kill('SIGKILL')
    },
  }
}

// An address, on the base where it begins with ?
export const address = (given, base = env.DRIVE_BASE ?? 'http://localhost:5300/') => (given.startsWith('?') ? `${base}${given}` : given)

// Runs the steps of the command line on a page, in order. It gives whether one of them waited for an attribute
async function perform(page, steps) {
  let waited = false
  for (const step of steps) {
    const [kind, rest = ''] = step.split(/:(.*)/s)
    const numbers = rest.split(',').map(Number)
    if (kind === 'until') {
      await page.attribute(rest)
      waited = true
    } else if (kind === 'sleep') await sleep(numbers[0])
    else if (kind === 'press') await page.press(numbers[0], numbers[1])
    else if (kind === 'drag') await page.drag(numbers[0], numbers[1], numbers[2], numbers[3], numbers[4])
    else if (kind === 'key') await page.hold(rest.split(',')[0], Number(rest.split(',')[1]))
    else if (kind === 'shot') await page.shot(rest)
    else throw new Error(`No step ${step}`)
  }
  return waited
}

async function command(words) {
  const [verb, ...rest] = words
  if (verb === 'compare') {
    const chrome = await launch({ port: Number(env.DRIVE_PORT ?? 9333) })
    try {
      const box = rest[2] ? rest[2].split(',').map(Number) : undefined
      const found = await chrome.compare(load(rest[0]), load(rest[1]), box)
      console.log(JSON.stringify({ mean: round(found.mean), share: round(found.share, 5), edge: round(found.edge, 5) }))
    } finally {
      await chrome.close()
    }
    return
  }
  if (verb !== 'read' && verb !== 'shot') throw new Error('Commands: read <address> [step ...], shot <address> <file> [step ...], compare <a.png> <b.png> [x0,y0,x1,y1]')
  const chrome = await launch({ port: Number(env.DRIVE_PORT ?? 9333) })
  try {
    const page = await chrome.page()
    await page.goto(address(rest[0]), 'document.querySelector("#stage")')
    const steps = verb === 'shot' ? rest.slice(2) : rest.slice(1)
    if (!(await perform(page, steps))) await page.until('document.querySelector("#stage")?.dataset.held === "true" || document.querySelector("#stage")?.dataset.result', 120000)
    if (verb === 'shot') await page.shot(rest[1])
    console.log(JSON.stringify(await page.attributes(), null, 1))
    if (page.log.length > 0) console.log(page.log.join('\n'))
  } finally {
    await chrome.close()
  }
}

if (argv[1] && import.meta.url === pathToFileURL(argv[1]).href) {
  try {
    await command(argv.slice(2))
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    exit(1)
  }
}
