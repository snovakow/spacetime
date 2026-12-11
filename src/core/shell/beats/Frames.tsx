import { useEffect, useRef } from 'react'
import type { Canvas2D } from '../../canvas/tile.ts'
import type { PullbackView } from '../../game/beats/pullback.ts'
import { sayLength } from '../../scale/format.ts'
import type { BeatView } from '../registry.tsx'

// The frames of the pull back: a square for each power of ten between its two sizes, each with its length at its
// corner, drawn about the middle of the screen at the size the view stands at. The frame of the size in view is a
// fixed share of the screen, so each power out shrinks the frames by ten as the next comes in. The length of the
// frame nearest the size in view is also named on the page, a word written only when it changes. It is drawn from
// the one frame at the sequence's clock, and names each length with words made once, as the view begins

// The frame of the size the view stands at, as a share of the screen's shorter side
const share = 0.42
// The smallest frame drawn, and the largest, as shares of that frame
const least = 0.02
const most = 5
// The most points a pixel of the canvas is drawn with
const sharpest = 2

const line = 'rgba(255, 255, 255, 0.7)'
const word = 'rgba(255, 255, 255, 0.9)'

export const Frames: BeatView = ({ host, play, beat }) => {
  const surface = useRef<HTMLCanvasElement>(null)
  const named = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    const canvas = surface.current
    const sizeWord = named.current
    const context: Canvas2D | null = canvas ? canvas.getContext('2d') : null
    const spec = play.steps[play.step]?.beats[beat]
    if (!canvas || !sizeWord || !context || spec?.kind !== 'pullback') return () => {}
    // Every power of ten between the two sizes, and its length in words
    const from = spec.from !== undefined && spec.from > 0 ? Math.log10(spec.from) : 0
    const to = spec.to !== undefined && spec.to > 0 ? Math.log10(spec.to) : from
    const first = Math.ceil(Math.min(from, to) - 1e-9)
    const last = Math.floor(Math.max(from, to) + 1e-9)
    const said: string[] = []
    for (let power = first; power <= last; power++) said.push(sayLength(10 ** power))
    const text = sizeWord.appendChild(document.createTextNode(''))
    // The power last named
    let nearest = NaN

    let width = 0
    let height = 0
    let ratio = 1
    const measure = (): void => {
      width = canvas.clientWidth
      height = canvas.clientHeight
      ratio = Math.min(window.devicePixelRatio || 1, sharpest)
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    measure()

    const draw = (): void => {
      const view = play.viewOf(beat)
      if (typeof view !== 'number') return
      const at: PullbackView = view
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      const base = Math.min(width, height) * share
      context.lineWidth = 1.5
      context.strokeStyle = line
      context.fillStyle = word
      context.font = '13px system-ui, sans-serif'
      context.textBaseline = 'bottom'
      for (let power = first; power <= last; power++) {
        const scale = 10 ** (power - at)
        if (scale < least || scale > most) continue
        const side = base * scale
        const left = width / 2 - side / 2
        const top = height / 2 - side / 2
        // A frame fades in as it grows from the smallest drawn, and out as it nears the largest
        context.globalAlpha = Math.min(1, Math.log10(scale / least) / 0.7, Math.log10(most / scale) / 0.7)
        context.strokeRect(left, top, side, side)
        context.fillText(said[power - first], left + 4, top - 3)
      }
      context.globalAlpha = 1
      const whole = Math.max(first, Math.min(last, Math.round(at)))
      if (whole !== nearest) {
        nearest = whole
        text.data = said[whole - first] ?? ''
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
      <p className="beat-size" ref={named} />
    </>
  )
}
