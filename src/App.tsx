import { Canvas } from '@react-three/fiber'
import { createRenderer } from './renderer.ts'
import { Scene } from './scene/Scene.tsx'

// Behind the squad and above it, looking down the track
const camera = { fov: 50, near: 0.1, far: 200, position: [0, 8, 14] as const }

function App() {
  return (
    <Canvas gl={createRenderer} camera={camera} flat shadows="percentage">
      <Scene />
    </Canvas>
  )
}

export default App
