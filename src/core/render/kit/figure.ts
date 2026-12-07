// Not built yet.

// A figure is a skeleton and its clips, made in code: data, which the stage builds a skeleton and a mixer's
// clips from, so that a look holds no object of the renderer's. This file holds what a figure is; its maker,
// which builds the skeleton and the clips for a skin that plays them on a mixer of its own, comes with the
// motion it serves

// One bone: its name, the bone it hangs from, where none is the root, and where it sits from that bone at rest.
// A bone is counted by its place in the figure's list: the shape a figure moves says, for each of its vertices,
// which bones it follows by those counts and how far it follows each, as three's skinIndex and skinWeight
export interface Bone {
  readonly name: string
  readonly parent?: string
  readonly at: readonly [x: number, y: number, z: number]
}

// One moment of a bone in a clip: how far through the clip it falls, 0 to 1, and how the bone is turned then,
// about its x, y and z in radians, and moved from its rest where it is. Between two moments a bone turns the
// short way and moves in a straight line
export interface Key {
  readonly at: number
  readonly turn?: readonly [x: number, y: number, z: number]
  readonly move?: readonly [x: number, y: number, z: number]
}

// A clip: how long one cycle of it lasts, in the world's seconds, and each moving bone's moments in order, by
// the bone's name. It loops unless once is set, and a clip that loops comes round to its first moment at its
// end, so it writes none there
export interface Clip {
  readonly seconds: number
  readonly tracks: Readonly<Record<string, readonly Key[]>>
  readonly once?: boolean
}

export interface Figure {
  // A parent stands before the bones that hang from it
  readonly bones: readonly Bone[]
  // By name. A crowd's squads play the first
  readonly clips: Readonly<Record<string, Clip>>
}
