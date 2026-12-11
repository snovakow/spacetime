import { useEffect, useRef } from 'react'
import type { CountSpec, CountView } from '../../game/beats/count.ts'
import type { BeatView } from '../registry.tsx'

// The counter of years: a whole number of years written out in full, to three figures and noughts after them, with
// a comma at every third place, and the name of the last mark it has passed beneath it. A count far into the future
// grows across the screen, smaller as it grows, until it runs out of digits and reads ∞.
//
// It is written from the one frame, a digit at a time into text kept for each place, and a place, a comma, the
// mark or the size is written only when it changes, so that a frame makes nothing: no React state changes for
// it, and no number is turned into new text

// The places it has room for: 10¹⁰⁰ is a one and a hundred noughts
const places = 101
// The figures it gives before its noughts
const figures = 3
const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const
// How many characters the counter holds, as text for the style that sizes it, for each length it may be
const lengths = Array.from({ length: places + Math.floor(places / 3) + 2 }, (_, length) => String(length))

// A count that names no mark, kept so that a frame makes no list
const noMarks: readonly { readonly at: number; readonly name: string }[] = []

// The date a count stands at, in years from today, from what its view reads
function dateOf(spec: CountSpec, view: CountView): number {
  if (spec.by === 'powers') return view
  const from = spec.from ?? 0
  return from + (spec.to !== undefined && spec.to < from ? -view : view)
}

export const Counter: BeatView = ({ host, play, beat }) => {
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = holder.current
    const number = element?.querySelector<HTMLElement>('.count-number')
    const infinity = element?.querySelector<HTMLElement>('.count-infinity')
    const named = element?.querySelector<HTMLElement>('.count-mark')
    if (!element || !number || !infinity || !named) return () => {}
    // One span a place, most significant first, each with its text, and a comma after each third place from the
    // right; what each last showed
    const texts: Text[] = []
    const spans: HTMLElement[] = []
    const commas: HTMLElement[] = []
    for (let place = places - 1; place >= 0; place--) {
      const span = number.appendChild(document.createElement('span'))
      span.hidden = true
      spans[place] = span
      texts[place] = span.appendChild(document.createTextNode(''))
      if (place > 0 && place % 3 === 0) {
        const comma = number.appendChild(document.createElement('span'))
        comma.textContent = ','
        comma.hidden = true
        commas[place] = comma
      }
    }
    const markText = named.appendChild(document.createTextNode(''))
    const shown = new Int8Array(places).fill(-1)
    // The places in use, the mark last named, and whether ∞ is shown, as last written
    let used = -1
    let mark = -2
    let endless: boolean | null = null

    const draw = (): void => {
      const spec = play.steps[play.step]?.beats[beat]
      const view = play.viewOf(beat)
      if (spec?.kind !== 'count' || typeof view !== 'number') return
      const ended = !Number.isFinite(view)
      if (ended !== endless) {
        endless = ended
        number.hidden = ended
        infinity.hidden = !ended
      }

      // The mark is the last of those its date has passed
      const marks = spec.marks ?? noMarks
      const date = dateOf(spec, view)
      let passed = -1
      for (let place = 0; place < marks.length; place++) if (ended || marks[place].at <= date) passed = place
      if (passed !== mark) {
        mark = passed
        markText.data = passed < 0 ? '' : marks[passed].name
      }
      if (ended) return

      // Its whole years, to three figures: the figures as a whole number and the place of the last of them
      const years = Math.max(0, Math.round(view))
      let top = years < 1 ? 0 : Math.floor(Math.log10(years))
      let lead = years
      let low = 0
      if (top >= figures) {
        low = top - figures + 1
        lead = Math.round(years / 10 ** low)
        // Rounding may carry into a figure more
        if (lead >= 10 ** figures) {
          lead /= 10
          low += 1
          top += 1
        }
      }
      top = Math.min(top, places - 1)
      if (top !== used) {
        for (let place = 0; place < places; place++) {
          const on = place <= top
          if (spans[place].hidden === on) spans[place].hidden = !on
          const comma = commas[place]
          if (comma && comma.hidden === place <= top) comma.hidden = place > top
        }
        used = top
        element.style.setProperty('--length', lengths[top + 1 + Math.floor(top / 3)])
      }
      for (let place = 0; place <= top; place++) {
        const digit = place < low ? 0 : Math.floor(lead / 10 ** (place - low)) % 10
        if (shown[place] !== digit) {
          shown[place] = digit
          texts[place].data = digits[digit]
        }
      }
    }
    draw()
    const stop = host.onFrame(draw)
    return () => {
      stop()
      number.replaceChildren()
      named.replaceChildren()
    }
  }, [host, play, beat])

  return (
    <div className="beat-counter" ref={holder}>
      <p className="count-number" />
      <p className="count-infinity" hidden>
        ∞
      </p>
      <p className="count-mark" />
    </div>
  )
}
