import { color, mix, positionGeometry, smoothstep } from 'three/tsl'
import { BoxGeometry, CapsuleGeometry, ConeGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, OctahedronGeometry, SphereGeometry } from 'three/webgpu'
import { bob, chain, ranked, spin } from '../kit/motion.ts'
import type { CrowdSkin } from './skin.ts'

// The plain forms of the four crowds, in the palette's colours: what a crowd is drawn with where its look gives
// it no skin. Each shape is made standing on the strip, its foot at height 0, and facing its own z

// A unit: a capsule this wide and this tall
const radius = 0.16
const height = 0.62

// The mass's units. Each wears a dark visor on the side the mass is heading, so that a turn is seen, hops as it
// goes, and stands larger by its rank
export const plainUnits: CrowdSkin = {
  near(context) {
    const material = new MeshStandardNodeMaterial({ roughness: 0.6 })
    // Along the shape's own z, counted towards the way the mass heads: the strip's far end is against z
    const ahead = positionGeometry.z.mul(context.nodes.heading).negate()
    const visor = smoothstep(0.05, 0.08, ahead).mul(smoothstep(0.36, 0.39, positionGeometry.y)).mul(smoothstep(0.53, 0.5, positionGeometry.y))
    material.colorNode = mix(color(context.palette.unit), color('#0e1c22'), visor)
    return { geometry: new CapsuleGeometry(radius, height - 2 * radius, 4, 8).translate(0, height / 2, 0), material }
  },
  motion: chain(ranked(0.45), bob(0.1, 2.4)),
}

// A body that is a threat, or is not marked as prey: a spike
const spike: CrowdSkin['near'] = (context) => ({
  geometry: new ConeGeometry(0.2, 0.62, 6).translate(0, 0.31, 0),
  material: new MeshStandardNodeMaterial({ color: context.palette.threat, roughness: 0.7 }),
})

// The bodies of every cast a look gives no skin: spikes, and round where a body is marked as prey, so that the
// two differ in shape and not in colour alone
export const plainBodies: CrowdSkin = {
  near: spike,
  marked: {
    near: (context) => ({
      geometry: new SphereGeometry(0.2, 10, 8).translate(0, 0.2, 0),
      material: new MeshStandardNodeMaterial({ color: context.palette.prey, roughness: 0.7 }),
    }),
  },
}

// A shot: a short bright bar along the strip, at the height it leaves a unit
export const plainShots: CrowdSkin = {
  near: (context) => ({
    geometry: new BoxGeometry(0.07, 0.07, 0.5).translate(0, 0.4, 0),
    material: new MeshBasicNodeMaterial({ color: context.palette.shot }),
  }),
}

// A pickup: a gem that turns and hops over the strip
export const plainPickups: CrowdSkin = {
  near: (context) => ({
    geometry: new OctahedronGeometry(0.2).translate(0, 0.42, 0),
    material: new MeshStandardNodeMaterial({ color: context.palette.pickup, roughness: 0.35, flatShading: true }),
  }),
  motion: chain(spin(0.4), bob(0.08, 1.2)),
}
