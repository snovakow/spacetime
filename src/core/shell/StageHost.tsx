import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { asWebGPU, loseDevice } from '../render/backend.ts'
import { createStage } from '../render/stage.ts'
import type { Host } from './host.ts'

// The bridge between the Canvas and the host: it makes the stage for the Canvas's renderer, scene and camera,
// hands it to the host, which feeds it what the store holds, and disposes of it with the Canvas. Every frame it
// calls the host's one frame at a priority above none, which stops the Canvas's own render: the stage draws
export function StageHost({ host }: { host: Host }): null {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    const renderer = asWebGPU(gl)
    const stage = createStage(renderer, scene, camera, host.stageEvents)
    host.attach(stage, { lose: () => loseDevice(renderer) })
    return () => {
      host.detach(stage)
      stage.dispose()
    }
  }, [host, gl, scene, camera])

  useFrame((_, delta) => void host.frame(delta), 1)
  return null
}
