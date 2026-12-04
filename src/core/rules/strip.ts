import type { Window } from './window.ts'
import { windowFaults } from './window.ts'

// The strip a level is played on, as the rules hold it: flat, s along it from 0 at its near end to its length at
// its far end, and x across it from its middle. The rules hold no curve: the drawing bends the strip

// A wall runs along the strip at one place across it, and parts the lanes on its two sides. It lets the mass
// through while its window is open, and one with no window stays shut until something of the level frees it
export interface Wall {
  readonly s: readonly [from: number, to: number]
  readonly x: number
  readonly open?: Window
}

export interface Strip {
  readonly length: number
  readonly width: number
  readonly walls: readonly Wall[]
}

// Whether a thing this wide, standing at s and x, is wholly on the strip
export function holds(strip: Strip, s: number, x: number, width = 0): boolean {
  return s >= 0 && s <= strip.length && Math.abs(x) + width / 2 <= strip.width / 2
}

// The lane a place stands in: the stretch across the strip between the nearest shut walls beside it, or the
// strip's own edges. open says of each wall, by its place in the strip's list, whether it lets the mass through
export function laneAt(
  strip: Strip,
  open: readonly { readonly open: boolean }[],
  s: number,
  x: number,
  out: { left: number; right: number },
): void {
  out.left = -strip.width / 2
  out.right = strip.width / 2
  for (let i = 0; i < strip.walls.length; i++) {
    const wall = strip.walls[i]
    if (open[i].open || s < wall.s[0] || s > wall.s[1]) continue
    if (wall.x <= x) out.left = Math.max(out.left, wall.x)
    else out.right = Math.min(out.right, wall.x)
  }
}

// Every fault in a strip, in words
export function stripFaults(strip: Strip): readonly string[] {
  const faults: string[] = []
  if (!(strip.length > 0)) faults.push(`The strip's length, ${strip.length}, is not above 0.`)
  if (!(strip.width > 0)) faults.push(`The strip's width, ${strip.width}, is not above 0.`)
  strip.walls.forEach((wall, place) => {
    const [from, to] = wall.s
    if (!(to > from)) faults.push(`Wall ${place} ends at ${to}, no further along than it starts.`)
    if (!holds(strip, from, wall.x) || !holds(strip, to, wall.x)) faults.push(`Wall ${place} runs off the strip.`)
    if (wall.open) faults.push(...windowFaults(wall.open, `Wall ${place}`))
  })
  return faults
}
