import type { JourneyRule } from './journeyRule.ts'

// What the fuse carries from one level to the next: the count the level before ended on, which is the mass that
// fused into this level's first unit, and the stars that finish won. A mass of 0 is nothing fused, which is how
// a journey begins
interface Fused {
  readonly mass: number
  readonly stars: 0 | 1 | 2 | 3
}

interface FuseNumbers {
  // The count a level starts on where the level before it was finished at critical mass
  headStart: number
}

const nothing: Fused = Object.freeze({ mass: 0, stars: 0 })

// A value that is an object of named members, and not an array
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value)

// A count in digits, its thousands parted, the same wherever it is read
function said(count: number): string {
  let digits = String(Math.floor(count))
  let parted = ''
  for (; digits.length > 3; digits = digits.slice(0, -3)) parted = `,${digits.slice(-3)}${parted}`
  return digits + parted
}

// The fuse: the mass that finishes a level becomes the first unit of the next. The level still starts with one
// unit, which is that mass fused, and a finish at critical mass, three stars, gives the unit a head start: the
// next level begins on the rule's own count in place of 1. Only a finish fuses: a mass that was lost carries
// nothing on. What a level carries on is its own last finish alone, so a second finish replaces what the first
// left, for better or worse
export const fuse: JourneyRule<Fused, FuseNumbers> = {
  built: true,
  tuning: { headStart: 5 },
  fresh: () => nothing,
  parse(saved) {
    if (!isRecord(saved)) return nothing
    const { mass, stars } = saved
    if (typeof mass !== 'number' || !Number.isFinite(mass) || mass < 1) return nothing
    return { mass: Math.floor(mass), stars: stars === 1 || stars === 2 || stars === 3 ? stars : 0 }
  },
  begin(world, carried, numbers) {
    if (carried.mass > 0 && carried.stars === 3) world.count = Math.max(1, Math.floor(numbers.headStart))
  },
  end: (_carried, _world, result) => (result.finished && result.count >= 1 ? { mass: result.count, stars: result.stars } : nothing),
  shows(carried, naming) {
    if (carried.mass <= 0) return []
    const line = carried.stars === 3 ? `${said(carried.mass)} fused into one, with a head start` : `${said(carried.mass)} fused into one`
    return [{ id: 'fuse', name: naming.name('fuse', 'Fused'), line }]
  },
}
