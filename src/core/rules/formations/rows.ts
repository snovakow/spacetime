import type { Formation } from '../formation.ts'

interface RowsNumbers {
  // How far apart neighbouring units stand, along a row and from one row to the next
  spacing: number
  // How many times wider than deep the mass stands where it has the room
  wide: number
}

// Units in rows across the strip, about the centre: the first row foremost and a last row that is short
// rearmost, each row centred. The rows are as wide as the lane lets them be and no wider than keeps the shape,
// so the mass grows long through a gap and spreads out on open ground
export const rows: Formation<{}, RowsNumbers> = {
  built: true,
  tuning: { spacing: 0.42, wide: 2 },
  slot(index, count, spread, lane, _spec, numbers, out) {
    const gap = numbers.spacing * spread
    if (!(gap > 0) || count < 1) {
      out.s = 0
      out.x = 0
      return
    }
    // As many abreast as stand in the lane, with a unit on each of its edges at the most
    const fit = Math.max(1, Math.floor(lane / gap) + 1)
    const abreast = Math.min(fit, Math.max(1, Math.ceil(Math.sqrt(count * numbers.wide))))
    const deep = Math.ceil(count / abreast)
    const row = Math.floor(index / abreast)
    const inRow = row === deep - 1 ? count - row * abreast : abreast
    out.s = ((deep - 1) / 2 - row) * gap
    out.x = (index - row * abreast - (inRow - 1) / 2) * gap
  },
}
