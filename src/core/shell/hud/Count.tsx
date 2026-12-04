import { useEffect, useRef } from 'react'
import type { Host } from '../host.ts'

// The count on screen: health, strength and score at once. It is written from the one frame as it changes, a
// digit at a time into text kept for each place, so that a frame writes it without making anything: no React
// state changes for it, and no number is turned into new text

// The places it has room for, which no count a level reaches fills
const places = 9
const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

export function Count({ host }: { host: Host }) {
  const holder = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = holder.current
    if (!element) return () => {}
    // One text a place, most significant first, each set to one of the ten digits or to nothing
    const texts: Text[] = []
    for (let place = 0; place < places; place++) texts.push(element.appendChild(document.createTextNode('')))
    let shown = -1
    const stop = host.onFrame((view) => {
      const count = view.run ? view.run.count : -1
      if (count === shown) return
      shown = count
      element.hidden = count < 0
      let left = Math.max(0, Math.min(10 ** places - 1, count))
      for (let place = places - 1; place >= 0; place--) {
        const shows = place === places - 1 || left > 0
        texts[place].data = shows ? digits[left % 10] : ''
        left = Math.floor(left / 10)
      }
    })
    return () => {
      stop()
      for (const text of texts) text.remove()
    }
  }, [host])

  return <div className="count" ref={holder} hidden />
}
