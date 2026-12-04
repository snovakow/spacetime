import { WebGPURenderer } from 'three/webgpu'

// The renderer: three's WebGPURenderer, drawing with WebGPU where the browser offers it and with its own WebGL 2
// fallback where it does not, or where the fallback is asked for, to compare the two. It names no game, in what
// it logs or in what it throws

// Whether a renderer started on WebGPU, and not on its WebGL 2 fallback
export function onWebGPU(renderer: WebGPURenderer): boolean {
  return 'isWebGPUBackend' in renderer.backend
}

// A renderer for a canvas, started. backend asks for the WebGL 2 fallback, or leaves the choice to the browser.
// fallBack is called when a renderer that started on WebGPU loses its device, for whoever made it to start again
// on the fallback. report is told what it started on
export async function createRenderer(canvas: object, backend: 'auto' | 'webgl', fallBack: () => void, report: (started: { name: string; webgpu: boolean }) => void): Promise<WebGPURenderer> {
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('The renderer draws to an HTML canvas')
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: backend === 'webgl' })
  await renderer.init()
  const webgpu = onWebGPU(renderer)
  const name = webgpu ? 'WebGPU' : 'WebGL 2'
  const lost = renderer.onDeviceLost
  renderer.onDeviceLost = (info) => {
    lost.call(renderer, info)
    if (webgpu) fallBack()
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
// on purpose would not
export function loseDevice(renderer: WebGPURenderer): void {
  const backend = renderer.backend
  const webgpu = onWebGPU(renderer)
  if ('device' in backend && backend.device instanceof GPUDevice) backend.device.destroy()
  renderer.onDeviceLost({ api: webgpu ? 'WebGPU' : 'WebGL', message: 'The device was lost on request', reason: null, originalEvent: null })
}
