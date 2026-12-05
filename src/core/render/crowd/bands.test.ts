import assert from 'node:assert/strict'
import test from 'node:test'
import { createCrowd } from '../../rules/world.ts'
import type { Crowd } from '../../rules/world.ts'
import { qualityOf } from '../quality.ts'
import type { Quality } from '../quality.ts'
import { band } from './bands.ts'
import type { Banded } from './bands.ts'

// A tier's numbers with the bands' own changed: the near band up to 30, the middle up to 70, as the full tier
// has them, unless a test says otherwise
const tier = (bands: Partial<Quality['bands']> = {}, instances = Infinity): Quality => ({ ...qualityOf('full'), bands: { near: 30, middle: 70, nearCap: 1500, ...bands }, instances })

// A crowd whose rows stand at these places along the strip
function standing(places: readonly number[]): Crowd {
  const crowd = createCrowd(places.length)
  places.forEach((s, row) => {
    crowd.s[row] = s
    crowd.count += 1
  })
  return crowd
}

// Sorts every row of a crowd, and gives the rows of each band as they were sorted
function sorted(crowd: Crowd, rigS: number, quality: Quality): Banded & { rows: Uint32Array; nearRows: number[]; middleRows: number[]; farRows: number[] } {
  const rows = Uint32Array.from({ length: crowd.count }, (_, row) => row)
  const out: Banded = { near: 0, middle: 0, far: 0, each: 1 }
  band(crowd, rows, crowd.count, rigS, quality, out)
  const list = [...rows]
  return { ...out, rows, nearRows: list.slice(0, out.near), middleRows: list.slice(out.near, out.near + out.middle), farRows: list.slice(out.near + out.middle, out.near + out.middle + out.far) }
}

const ascending = (rows: readonly number[]): number[] => [...rows].sort((a, b) => a - b)

await test('every row falls into one band by how far along the strip it stands from the rig', () => {
  const places = [100, 129.9, 130, 150, 169.9, 170, 400, 100.5, 260, 131]
  const crowd = standing(places)
  const banded = sorted(crowd, 100, tier())
  assert.deepEqual([banded.near, banded.middle, banded.far, banded.each], [3, 4, 3, 1])
  assert.deepEqual(ascending(banded.nearRows), [0, 1, 7])
  assert.deepEqual(ascending(banded.middleRows), [2, 3, 4, 9])
  assert.deepEqual(ascending(banded.farRows), [5, 6, 8])
  assert.deepEqual(ascending([...banded.rows]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'the list still holds every row once')
})

await test('the bands are measured from the rig, wherever it stands: behind the mass, or off it after a turn', () => {
  const crowd = standing([200, 220, 240, 260, 280, 300])
  assert.deepEqual(ascending(sorted(crowd, 195, tier()).nearRows), [0, 1])
  assert.deepEqual(ascending(sorted(crowd, 255, tier()).nearRows), [2, 3, 4])
  const off = sorted(crowd, 165, tier())
  assert.deepEqual([off.near, off.middle, off.far], [0, 2, 4])
  // What stands behind the rig is banded by how far off it is, as what stands ahead of it is
  const behind = sorted(crowd, 285, tier())
  assert.deepEqual(ascending(behind.nearRows), [3, 4, 5])
  assert.deepEqual(ascending(behind.middleRows), [1, 2])
  assert.deepEqual(behind.farRows, [0])
})

await test('past its cap the near band keeps the nearest, and the nearest beyond it take the middle shape', () => {
  // A hundred rows through the near band, a quarter of a unit apart, and two in the middle band
  const places = Array.from({ length: 100 }, (_, row) => 50 + row * 0.25)
  const crowd = standing([...places, 90, 95])
  const banded = sorted(crowd, 50, tier({ nearCap: 40 }))
  assert.deepEqual([banded.near, banded.middle, banded.far], [40, 62, 0])
  const furthestKept = Math.max(...banded.nearRows.map((row) => crowd.s[row]))
  const nearestMoved = Math.min(...banded.middleRows.map((row) => crowd.s[row]))
  // The cap falls within one step of the band's length, so the two meet no further apart than that
  assert.ok(furthestKept - nearestMoved < 30 / 64 + 1e-6, `the furthest kept stands at ${furthestKept}, the nearest moved at ${nearestMoved}`)
  assert.ok(furthestKept < 50 + 40 * 0.25 + 30 / 64)

  // Under the cap, and at it, nothing moves
  assert.equal(sorted(crowd, 50, tier({ nearCap: 100 })).near, 100)
  assert.equal(sorted(crowd, 50, tier({ nearCap: 5000 })).near, 100)
  // A cap of none leaves the near band empty
  assert.deepEqual([sorted(crowd, 50, tier({ nearCap: 0 })).near, sorted(crowd, 50, tier({ nearCap: 0 })).middle], [0, 102])
})

await test('rows that stand at one place are capped to the number, whichever of them stay', () => {
  const crowd = standing(Array.from({ length: 50 }, () => 60))
  const banded = sorted(crowd, 50, tier({ nearCap: 20 }))
  assert.deepEqual([banded.near, banded.middle, banded.far], [20, 30, 0])
})

await test('past the instances a tier allows, the far band draws one row for every few, and the same ones each time', () => {
  // Twenty near, and six thousand far off
  const places = [...Array.from({ length: 20 }, (_, row) => 10 + row), ...Array.from({ length: 6000 }, (_, row) => 200 + row * 0.02)]
  const crowd = standing(places)
  const whole = sorted(crowd, 0, tier())
  assert.deepEqual([whole.near, whole.middle, whole.far, whole.each], [20, 0, 6000, 1], 'a tier with no limit draws every row')

  const thinned = sorted(crowd, 0, tier({}, 1020))
  assert.equal(thinned.each, 6)
  assert.equal(thinned.near, 20)
  assert.ok(thinned.far <= 1000 && thinned.far >= 990, `it draws ${thinned.far}`)
  assert.ok(thinned.farRows.every((row) => row % 6 === 0 && crowd.s[row] >= 200))
  // Sorted again from another order of the same rows, the same ones are drawn
  const rows = Uint32Array.from({ length: crowd.count }, (_, row) => crowd.count - 1 - row)
  const out: Banded = { near: 0, middle: 0, far: 0, each: 1 }
  band(crowd, rows, crowd.count, 0, tier({}, 1020), out)
  assert.deepEqual(ascending([...rows].slice(out.near + out.middle, out.near + out.middle + out.far)), ascending(thinned.farRows))
  assert.deepEqual(ascending([...rows]), ascending([...thinned.rows]), 'and the rows left out are still in the list, after those drawn')

  // A crowd within the tier's instances is drawn whole, however far off it stands
  assert.equal(sorted(crowd, 0, tier({}, 6020)).each, 1)
})

await test('only the first count of the list is sorted, and a list of none sorts to nothing', () => {
  const crowd = standing([10, 200, 20, 300])
  const rows = Uint32Array.from([3, 2, 1, 0])
  const out: Banded = { near: 9, middle: 9, far: 9, each: 9 }
  band(crowd, rows, 2, 0, tier(), out)
  assert.deepEqual([out.near, out.middle, out.far, out.each], [1, 0, 1, 1])
  assert.deepEqual([...rows], [2, 3, 1, 0])
  band(crowd, rows, 0, 0, tier(), out)
  assert.deepEqual([out.near, out.middle, out.far, out.each], [0, 0, 0, 1])
})
