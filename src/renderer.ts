import { WebGPURenderer } from 'three/webgpu'

// The Canvas's renderer: three's WebGPURenderer, drawing with WebGPU where the browser offers it and with its own
// WebGL 2 fallback where it doesn't. ?webgl in the page's address asks for the fallback anyway, to compare the two
export async function createRenderer({ canvas }: { canvas: object }) {
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Spacetime renders to an HTML canvas')
  const forceWebGL = new URLSearchParams(location.search).has('webgl')
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL })
  await renderer.init()
  console.info(`Spacetime: rendering with ${'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL 2'}`)
  return renderer
}
