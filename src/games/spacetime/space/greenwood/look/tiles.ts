import { layers } from '../../../../../core/kit.ts'
import type { TileSpec } from '../../../../../core/kit.ts'

// Greenwood's one tile that moves: the ridges across the valley, as three skylines one behind another, each
// sliding at its own rate, the furthest standing still. Their colours are the look's own names, so each variant
// draws them in its own haze. It is drawn on nothing: above its lines the sky shows, and the look lays the
// valley's mist under its foot.
//
// It loops in 1,024 ticks, the longest a tile may, so that the nearest ridge takes some eight seconds to cross
// one width and the ridges drift as far hills do past a walker
export const ridges: TileSpec = layers.tile({
  loop: 1024,
  layers: [
    { colour: 'ridgeFar', height: 0.74, rough: 0.09, slide: 0 },
    { colour: 'ridgeMid', height: 0.54, rough: 0.11, slide: 1 },
    { colour: 'ridgeNear', height: 0.34, rough: 0.1, slide: 2 },
  ],
  seed: 11,
})

// The look's tiles by name. The backdrop is the only part that asks for one, and it is built wherever the look
// is drawn, so the ridges are the look's first moving tile on every path to a run
export const tiles = { ridges }
