import { lights } from '../../../../../core/kit.ts'
import type { TileSpec } from '../../../../../core/kit.ts'

// Splinter's one tile that moves: the plasma, as soft lights that drift over the vessel's wall and swell where
// they cross. Its colours are the look's own names, so each variant draws it in its own light. It is drawn on
// nothing: where no light lies the wall shows as it is.
//
// It loops in 512 ticks, so that a light takes some eight seconds to cross one width of the tile and no two of
// them come round together inside a pulse
export const plasma: TileSpec = lights.tile({
  kind: 'discs',
  loop: 512,
  count: 11,
  size: 0.085,
  colours: ['plasmaWarm', 'plasmaPale', 'plasmaRose'],
  seed: 23,
})

// The look's tiles by name. The ground is the only part that asks for one, and it is built wherever a level is
// drawn, so the plasma is the look's first moving tile on every path to a run
export const tiles = { plasma }
