// A window of time, in the world's seconds: open from its start up to, and not at, its end. The world's seconds
// are scaled by the pace, so a window keeps its place in a level at any pace
export interface Window {
  readonly from: number
  readonly to: number
}

export function isOpen(span: Window, time: number): boolean {
  return time >= span.from && time < span.to
}

// Every fault in a window, in words, each beginning with the name of what holds it
export function windowFaults(span: Window, holder: string): readonly string[] {
  const faults: string[] = []
  if (!(span.from >= 0)) faults.push(`${holder} has a window that opens before the level starts, at ${span.from}.`)
  if (!(span.to > span.from)) faults.push(`${holder} has a window that shuts at ${span.to}, no later than it opens.`)
  return faults
}
