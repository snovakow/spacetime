import { OrbitControls } from '@react-three/drei'
import { useControls } from 'leva'
import { Crowd } from './Crowd.tsx'
import { Track } from './Track.tsx'

// The dusk the far end of the track fades into
const sky = '#1c2030'

// A first scene: a long track, the player's squad at its near end and a horde down it, each a crowd of instanced
// units in the number the panel sets
export function Scene() {
  const { squad, horde } = useControls({
    squad: { label: 'Squad', value: 30, min: 1, max: 300, step: 1 },
    horde: { label: 'Horde', value: 1000, min: 1, max: 2000, step: 10 },
  })

  return (
    <>
      <color attach="background" args={[sky]} />
      <fog attach="fog" args={[sky, 50, 130]} />
      <hemisphereLight args={['#dfe6ff', '#2a2f3d', 1.5]} />
      <directionalLight
        position={[6, 20, 10]}
        intensity={2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0005}
        shadow-camera-left={-45}
        shadow-camera-right={45}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-camera-near={1}
        shadow-camera-far={100}
      />
      <Track />
      <Crowd count={squad} color="#2bb3a0" position={[0, 0, 6]} />
      <Crowd count={horde} color="#e0862f" position={[0, 0, -32]} columns={16} />
      <OrbitControls target={[0, 0, -4]} />
    </>
  )
}
