import { Canvas } from '@react-three/fiber'
import { lazy, Suspense, useEffect, useRef } from 'react'
import type { ReactElement } from 'react'
import { useStore } from 'zustand'
import { createRenderer } from '../render/backend.ts'
import { qualityOf } from '../render/quality.ts'
import { Overlay } from './beats/Overlay.tsx'
import type { Host } from './host.ts'
import { Card } from './hud/Card.tsx'
import { Pause } from './hud/Pause.tsx'
import { Play } from './hud/Play.tsx'
import { Result } from './hud/Result.tsx'
import { Title } from './hud/Title.tsx'
import { MapView } from './maps/MapView.tsx'
import { StageHost } from './StageHost.tsx'

// What the debug view adds inside the Canvas, loaded only where the address asks for it
const DebugScene = lazy(() => import('./debug/Debug.tsx').then((loaded) => ({ default: loaded.DebugScene })))

// The game on the page: the stage's wrapper, which takes the player's presses and carries the read-out, with the
// Canvas inside it, and the screens laid over it as DOM. The Canvas's props stay as they are but for its key,
// which follows the backend, so that a lost device remounts it on the fallback, and its pixel ratio, which
// follows the tier
export function Game({ host }: { host: Host }): ReactElement {
  const { store } = host
  const screen = useStore(store, (state) => state.screen)
  const inPlay = useStore(store, (state) => state.run !== null)
  const backend = useStore(store, (state) => state.backend)
  const tier = useStore(store, (state) => state.tier)
  const wrapper = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = wrapper.current
    if (!element) return () => {}
    const unread = host.readout.attach(element)
    const unsteered = host.steer.attach(element)
    return () => {
      unsteered()
      unread()
    }
  }, [host])

  return (
    <div className="game">
      <div className="stage" id="stage" ref={wrapper}>
        <Canvas
          key={backend}
          gl={(defaults) =>
            createRenderer(
              defaults.canvas,
              backend,
              () => store.setState({ backend: 'webgl' }),
              (started) => store.setState({ drawing: started.webgpu ? 'webgpu' : 'webgl' }),
            )
          }
          dpr={[1, qualityOf(tier).pixelRatio]}
          flat
          shadows="percentage"
        >
          <StageHost host={host} />
          {host.flags.debug && (
            <Suspense fallback={null}>
              <DebugScene />
            </Suspense>
          )}
        </Canvas>
      </div>
      {inPlay && <Play host={host} />}
      {screen === 'title' && <Title host={host} />}
      {screen === 'map' && <MapView host={host} />}
      {screen === 'card' && <Card host={host} />}
      {screen === 'paused' && <Pause host={host} />}
      {screen === 'result' && <Result host={host} />}
      {(screen === 'passage' || screen === 'ending') && <Overlay host={host} />}
    </div>
  )
}
