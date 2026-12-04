// Not built yet.
import type { StageContext } from '../drawer.ts'
import type { CrowdShape, CrowdSkin, InstanceNodes } from './skin.ts'

// The far band draws a sprite in place of a shape: a card whose picture is the skin's own shape, rendered once
// from the rig's angle at a few phases of its motion, for a look, a tier and a backend. Until it is built there
// is no sprite, and the far band is not drawn

// A sprite's card, which the drawer draws as it draws any shape that is a card, and takes down with dispose
export interface Impostor extends CrowdShape {
  dispose(): void
}

// The sprite of a skin, from the shape the drawer already built of it, or null where the skin is drawn with no
// far band
export const createImpostor: (stage: StageContext, skin: CrowdSkin, shape: CrowdShape, instance: InstanceNodes) => Impostor | null = () => null
