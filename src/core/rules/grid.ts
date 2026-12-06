import type { Strip } from './strip.ts'
import type { Crowd } from './world.ts'

// A uniform grid over the strip: a crowd's rows are laid into square cells by where they stand, so that what
// stands near a place is found by looking in a few cells, not through the whole crowd. It is what keeps the work
// for each unit and each body near constant however many there are. A grid is made once and filled anew whenever
// the crowd has moved, and neither filling it nor asking it makes anything

export interface Grid {
  // Lays the crowd's rows into the cells, by where each stands now. What stands off the strip is laid in the
  // nearest cell at its edge, and is found from there
  fill(crowd: Crowd): void
  // The rows of the crowd last laid that stand within reach of a place, written to out. Gives how many were
  // written, which is no more than out holds
  within(s: number, x: number, reach: number, out: Int32Array): number
  // The row of the crowd last laid that stands nearest a place, within reach of it, or -1 where none does
  nearest(s: number, x: number, reach: number): number
}

// The side of a cell, in the strip's units, unless one is given: a few units of a mass stand in each
export const cellSide = 1

// A grid over a stretch this long and this wide, about the middle of its width, for a crowd of up to room rows
export function createGrid(length: number, width: number, room: number, side: number = cellSide): Grid {
  const along = Math.max(1, Math.ceil(length / side))
  const across = Math.max(1, Math.ceil(width / side))
  const edge = (across * side) / 2
  // Where each cell's rows begin in the list of rows, with one more entry for where the last cell's end
  const starts = new Uint32Array(along * across + 1)
  const next = new Uint32Array(along * across)
  const rows = new Uint32Array(room)
  let laid: Crowd | null = null

  const column = (s: number): number => Math.max(0, Math.min(along - 1, Math.floor(s / side)))
  const line = (x: number): number => Math.max(0, Math.min(across - 1, Math.floor((x + edge) / side)))

  return {
    fill(crowd) {
      const count = Math.min(crowd.count, room)
      starts.fill(0)
      for (let row = 0; row < count; row++) starts[column(crowd.s[row]) * across + line(crowd.x[row]) + 1] += 1
      for (let cell = 0; cell < next.length; cell++) {
        starts[cell + 1] += starts[cell]
        next[cell] = starts[cell]
      }
      for (let row = 0; row < count; row++) {
        const cell = column(crowd.s[row]) * across + line(crowd.x[row])
        rows[next[cell]] = row
        next[cell] += 1
      }
      laid = crowd
    },
    within(s, x, reach, out) {
      if (!laid) return 0
      const lastColumn = column(s + reach)
      const firstLine = line(x - reach)
      const lastLine = line(x + reach)
      let found = 0
      for (let c = column(s - reach); c <= lastColumn; c++) {
        for (let cell = c * across + firstLine; cell <= c * across + lastLine; cell++) {
          for (let at = starts[cell]; at < starts[cell + 1]; at++) {
            const row = rows[at]
            const ds = laid.s[row] - s
            const dx = laid.x[row] - x
            if (ds * ds + dx * dx > reach * reach) continue
            if (found === out.length) return found
            out[found] = row
            found += 1
          }
        }
      }
      return found
    },
    nearest(s, x, reach) {
      if (!laid) return -1
      const lastColumn = column(s + reach)
      const firstLine = line(x - reach)
      const lastLine = line(x + reach)
      let best = -1
      let least = reach * reach
      for (let c = column(s - reach); c <= lastColumn; c++) {
        for (let cell = c * across + firstLine; cell <= c * across + lastLine; cell++) {
          for (let at = starts[cell]; at < starts[cell + 1]; at++) {
            const row = rows[at]
            const ds = laid.s[row] - s
            const dx = laid.x[row] - x
            const apart = ds * ds + dx * dx
            if (apart > least || (apart === least && best >= 0)) continue
            least = apart
            best = row
          }
        }
      }
      return best
    },
  }
}

// The world has no place for a grid, so each is kept here beside the crowd it is made for, and goes when the
// crowd does
const grids = new WeakMap<Crowd, Grid>()

// The grid kept for a crowd on a strip, made the first time it is asked for. A run asks for the units' grid as
// it is made, and the bodies' phase for theirs as the run begins it, so that no step makes one
export function gridOf(crowd: Crowd, strip: Strip): Grid {
  let grid = grids.get(crowd)
  if (!grid) {
    grid = createGrid(strip.length, strip.width, crowd.capacity)
    grids.set(crowd, grid)
  }
  return grid
}
