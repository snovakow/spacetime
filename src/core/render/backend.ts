import { WebGPURenderer } from 'three/webgpu'

// The renderer: three's WebGPURenderer, drawing with WebGPU where the browser offers it and with its own WebGL 2
// fallback where it does not, or where the fallback is asked for, to compare the two. A renderer that started
// on WebGPU and then loses its device, or is told of an internal error, asks whoever made it to start again on
// the fallback: the canvas it draws to is done for, so the switch is a new canvas and a new renderer, and what
// is in play is kept by whoever holds it. It names no game, in what it logs or in what it throws

// How many more times the fallback's start is tried, and the milliseconds waited before each. A device is often
// lost because the browser's GPU process ended, and WebGL 2 cannot start until the browser has it running again
const retries = 20
const retryMs = 250

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

// Whether a renderer started on WebGPU, and not on its WebGL 2 fallback
export function onWebGPU(renderer: WebGPURenderer): boolean {
  return 'isWebGPUBackend' in renderer.backend
}

// Whether a renderer on the fallback started on a context that is already lost, as one made while the
// browser's GPU process is away may be
function startedLost(renderer: WebGPURenderer): boolean {
  const backend = renderer.backend
  return 'gl' in backend && backend.gl instanceof WebGL2RenderingContext && backend.gl.isContextLost()
}

// Whether what the renderer says of an error nothing caught is an internal error of WebGPU's. The renderer
// hands on the name of the error's class and does not tell one kind from another
function isInternalError(info: unknown): boolean {
  return typeof info === 'object' && info !== null && 'type' in info && info.type === 'GPUInternalError'
}

// A renderer for a canvas, started. The fallback's start is tried again for a few seconds where it fails or
// comes up lost, and any other start is tried once
async function start(canvas: HTMLCanvasElement, webgl: boolean): Promise<WebGPURenderer> {
  for (let tried = 0; ; tried++) {
    const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: webgl })
    let failure: unknown = null
    try {
      await renderer.init()
      if (!(webgl && startedLost(renderer))) return renderer
      failure = new Error('WebGL 2 started on a context that is lost')
    } catch (error) {
      failure = error
    }
    if (!webgl || tried >= retries) throw failure
    // What the start left is taken down. A renderer that never started has nothing to take down, and says so
    await renderer.dispose().catch(() => undefined)
    console.info(`WebGL 2 could not start, and is tried again: try ${tried + 2}`)
    await wait(retryMs)
  }
}

// A renderer for a canvas, started. backend asks for the WebGL 2 fallback, or leaves the choice to the browser.
// fallBack is called, once, when a renderer that started on WebGPU loses its device or is told of an internal
// error, for whoever made it to start again on the fallback. report is told what it started on
export async function createRenderer(canvas: object, backend: 'auto' | 'webgl', fallBack: () => void, report: (started: { name: string; webgpu: boolean }) => void): Promise<WebGPURenderer> {
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('The renderer draws to an HTML canvas')
  const renderer = await start(canvas, backend === 'webgl')
  const webgpu = onWebGPU(renderer)
  const name = webgpu ? 'WebGPU' : 'WebGL 2'

  let switched = false
  const fall = (why: string): void => {
    if (!webgpu || switched) return
    switched = true
    console.warn(`${why}: rendering goes on with WebGL 2`)
    fallBack()
  }
  const lost = renderer.onDeviceLost
  renderer.onDeviceLost = (info) => {
    lost.call(renderer, info)
    fall('The WebGPU device was lost')
  }
  const failed = renderer.onError
  renderer.onError = (info) => {
    failed.call(renderer, info)
    if (isInternalError(info)) fall('WebGPU reported an internal error')
  }

  console.info(`Rendering with ${name}`)
  report({ name, webgpu })
  return renderer
}

// The renderer a caller holds under another type: a Canvas types its renderer as the older one
export function asWebGPU(renderer: unknown): WebGPURenderer {
  if (renderer instanceof WebGPURenderer) return renderer
  throw new Error('The renderer is not a WebGPURenderer')
}

// Loses the renderer's device, as a check does: destroys it, then tells the renderer, which a device destroyed
// on purpose would not. So it proves the switch, and not the browser's own loss of a device. On the fallback
// there is no device to lose and nothing to fall back to, and nothing is done
export function loseDevice(renderer: WebGPURenderer): void {
  if (!onWebGPU(renderer)) return
  const backend = renderer.backend
  if ('device' in backend && backend.device instanceof GPUDevice) backend.device.destroy()
  renderer.onDeviceLost({ api: 'WebGPU', message: 'The device was lost on request', reason: null, originalEvent: null })
}
