import { OrbitControls, Stats } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { Leva, useControls } from 'leva'
import { useEffect, useMemo, useRef } from 'react'
import type { ComponentRef } from 'react'

// The debug view, loaded only where the page's address asks for it: the leva panel, the frame meter, and an
// orbit camera to look at the stage from anywhere. The marks that prove the drawing, a cross at the mass's centre
// and the first unit drawn as a dot, are the stage's own, which the same flag asks for

// The panel, outside the Canvas and outside StrictMode
export function DebugPanel() {
  return <Leva collapsed={false} />
}

// Inside the Canvas: the frame meter, and the orbit camera where the panel turns it on. The stage's rig places
// the Canvas's camera at every frame, so the orbit camera is one of its own, with the rig's lens: the stage draws
// the frame as ever, and then the same scene is drawn again over it from the orbit camera
export function DebugScene() {
  const { orbit } = useControls('Debug', { orbit: { label: 'Orbit camera', value: false } })
  const rig = useThree((state) => state.camera)
  const eye = useMemo(() => rig.clone(), [rig])
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)

  // Turned on, the orbit camera starts where the rig stands, looking where it looks
  useEffect(() => {
    const held = controls.current
    if (!orbit || !held) return
    eye.position.copy(rig.position)
    const ahead = rig.getWorldDirection(held.target.clone())
    held.target.copy(rig.position).addScaledVector(ahead, 15)
    held.update()
  }, [orbit, rig, eye])

  useFrame(({ gl, scene }) => {
    if (!orbit) return
    eye.projectionMatrix.copy(rig.projectionMatrix)
    eye.projectionMatrixInverse.copy(rig.projectionMatrixInverse)
    gl.render(scene, eye)
  }, 2)

  return (
    <>
      <Stats />
      {orbit && <OrbitControls ref={controls} camera={eye} />}
    </>
  )
}
