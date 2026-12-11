import { useEffect, useRef } from 'react'
import type { Canvas2D } from '../../canvas/tile.ts'
import type { RegearView } from '../../game/beats/regear.ts'
import type { LadderLayout } from '../../game/maps/map.ts'
import { maps } from '../../game/registry.ts'
import { sayPower } from '../../scale/format.ts'
import { drawLadder } from '../maps/ladder.ts'
import type { BeatView } from '../registry.tsx'

// The change of gear: the ladder of the journey that is passing, drawn up the middle of the screen through the one
// function that draws a ladder, with its focus at the middle as the beat moves it. As the focus climbs, a hand
// that stood still begins to turn, and a turning one becomes a solid ring. The ladder is laid out once, for the
// height of the screen, and drawn from the one frame at the sequence's clock. The power at the focus is named
// beside it, a word written only when it changes. The ladder writes data-focus and data-hand, as it does on a map

// The most points a pixel of the canvas is drawn with
const sharpest = 2

export const Regear: BeatView = ({ host, play, beat }) => {
  const surface = useRef<HTMLCanvasElement>(null)
  const named = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const canvas = surface.current
    const word = named.current
    const context: Canvas2D | null = canvas ? canvas.getContext('2d') : null
    const id = host.store.getState().journey
    const journey = host.game.journeys.find((one) => one.id === id)
    if (!canvas || !word || !context || !journey) return () => {}
    const set = (name: string, value: string | number): void => host.readout.set(name, value)

    let width = 0
    let height = 0
    let ratio = 1
    let ladder: LadderLayout | null = null
    // The power at the focus last named, and its name
    let power = NaN
    const text = word.appendChild(document.createTextNode(''))
    const measure = (): void => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      ratio = Math.min(window.devicePixelRatio || 1, sharpest)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      ladder = height > 0 ? (maps.ladders.layout({}, [journey], { at: 0, span: height, tick: 0 }).ladders[0] ?? null) : null
    }
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    measure()

    const draw = (): void => {
      const view = play.viewOf(beat)
      if (!ladder || typeof view !== 'number') return
      const focus: RegearView = view
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      context.translate(width / 2, 0)
      drawLadder(context, ladder, focus, play.tick + play.alpha, set)
      const whole = Math.round(focus)
      if (whole !== power) {
        power = whole
        text.data = sayPower(whole)
      }
    }
    draw()
    const stop = host.onFrame(draw)
    return () => {
      stop()
      observer.disconnect()
      text.remove()
    }
  }, [host, play, beat])

  return (
    <>
      <canvas className="beat-canvas" ref={surface} />
      <p className="beat-focus" ref={named} />
    </>
  )
}
