// Not built yet.

// A figure is a skeleton and its clips, made in code: data, which the stage builds a skeleton and a mixer's
// clips from, so that a look holds no object of the renderer's. This is its first form, and it is settled with
// the rest of the kit; its maker comes with the motion it serves

// One bone: its name, the bone it hangs from, where none is the root, and where it sits from that bone at rest
export interface Bone {
  readonly name: string
  readonly parent?: string
  readonly at: readonly [x: number, y: number, z: number]
}

// One moment of a bone in a clip: how far through the clip it falls, 0 to 1, and how the bone is turned then,
// about its x, y and z in radians, and moved from its rest where it is
export interface Key {
  readonly at: number
  readonly turn?: readonly [x: number, y: number, z: number]
  readonly move?: readonly [x: number, y: number, z: number]
}

// A clip: how long one cycle of it lasts, in the world's seconds, and each moving bone's moments in order, by
// the bone's name. It loops unless once is set
export interface Clip {
  readonly seconds: number
  readonly tracks: Readonly<Record<string, readonly Key[]>>
  readonly once?: boolean
}

export interface Figure {
  readonly bones: readonly Bone[]
  // By name. A crowd's squads play the first
  readonly clips: Readonly<Record<string, Clip>>
}
