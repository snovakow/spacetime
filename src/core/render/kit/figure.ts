import { AnimationClip, AnimationMixer, Euler, Bone as Joint, Quaternion, QuaternionKeyframeTrack, Skeleton, SkinnedMesh, Uint16BufferAttribute, Float32BufferAttribute, Vector3, VectorKeyframeTrack } from 'three/webgpu'
import type { AnimationAction, BufferGeometry, KeyframeTrack, NodeMaterial } from 'three/webgpu'

// A figure is a skeleton and its clips, made in code: data, which the stage builds a skeleton and a mixer's
// clips from, so that a look holds no object of the renderer's. This file holds what a figure is, and its
// makers: one gives a shape the bones each of its vertices follows, and one stands a shape on a skeleton built
// from the figure, with a mixer that plays its clips by the game's own time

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

// Where each bone sits at rest in the figure's own frame, three numbers a bone: its own place from its parent's
function restOf(figure: Figure): Float64Array {
  const rest = new Float64Array(figure.bones.length * 3)
  figure.bones.forEach((bone, place) => {
    const parent = bone.parent === undefined ? -1 : figure.bones.findIndex((one) => one.name === bone.parent)
    if (bone.parent !== undefined && (parent < 0 || parent >= place)) throw new Error(`The bone '${bone.name}' hangs from '${bone.parent}', which does not stand before it.`)
    for (let axis = 0; axis < 3; axis++) rest[place * 3 + axis] = bone.at[axis] + (parent < 0 ? 0 : rest[parent * 3 + axis])
  })
  return rest
}

// Gives a shape the bones each of its vertices follows, as three's skinIndex and skinWeight, worked out from
// where the vertex lies: a bone reaches from its own place to each bone that hangs from it, a vertex follows
// the bones that reach nearest it, four at the most, and follows each the more the nearer it reaches. A higher
// sharpness keeps a vertex more wholly to its nearest bone, which bends the shape more tightly at a joint. The
// shape is made in the figure's own frame, standing as the figure does at rest. Writes the shape and gives it
// back
export function weigh<G extends BufferGeometry>(shape: G, figure: Figure, sharpness = 4): G {
  const rest = restOf(figure)
  const bones = figure.bones
  // Each bone's reach as stretches from its own place: one to each of its children, or none where it has none
  const ends: number[][] = bones.map(() => [])
  bones.forEach((bone, place) => {
    if (bone.parent !== undefined) ends[bones.findIndex((one) => one.name === bone.parent)].push(place)
  })
  const position = shape.getAttribute('position')
  const indices = new Uint16Array(position.count * 4)
  const weights = new Float32Array(position.count * 4)
  const off = new Float64Array(bones.length)
  const order = bones.map((_, place) => place)
  for (let vertex = 0; vertex < position.count; vertex++) {
    const x = position.getX(vertex)
    const y = position.getY(vertex)
    const z = position.getZ(vertex)
    for (let bone = 0; bone < bones.length; bone++) {
      const ax = rest[bone * 3]
      const ay = rest[bone * 3 + 1]
      const az = rest[bone * 3 + 2]
      let least = Math.hypot(x - ax, y - ay, z - az)
      for (const end of ends[bone]) {
        const bx = rest[end * 3] - ax
        const by = rest[end * 3 + 1] - ay
        const bz = rest[end * 3 + 2] - az
        const length = bx * bx + by * by + bz * bz
        const along = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / length)) : 0
        least = Math.min(least, Math.hypot(x - ax - bx * along, y - ay - by * along, z - az - bz * along))
      }
      off[bone] = least
    }
    order.sort((a, b) => off[a] - off[b])
    const nearest = Math.max(off[order[0]], 1e-4)
    let sum = 0
    for (let place = 0; place < 4 && place < order.length; place++) {
      const weight = (nearest / Math.max(off[order[place]], 1e-4)) ** sharpness
      indices[vertex * 4 + place] = order[place]
      weights[vertex * 4 + place] = weight
      sum += weight
    }
    for (let place = 0; place < 4; place++) weights[vertex * 4 + place] /= sum
  }
  shape.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4))
  shape.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  return shape
}

// A shape stood on a skeleton built from a figure
export interface Stood {
  // The shape as three draws it on its skeleton, with its bones hung under it
  readonly mesh: SkinnedMesh<BufferGeometry, NodeMaterial>
  // What plays the clips, and each clip's own action by its name. Every action plays from the start, the first
  // clip's at its whole weight and the rest at none: a skin fades from one clip to another by the two weights
  readonly mixer: AnimationMixer
  readonly actions: Readonly<Record<string, AnimationAction>>
  // Poses the skeleton for this many of the world's seconds into every clip, one that loops come round and one
  // that plays once held at its end. It keeps nothing from one call to the next, so a held tick gives one pose,
  // and it makes nothing
  pose(seconds: number): void
  // Takes down the skeleton and the mixer. The shape and its material are whose made them
  dispose(): void
}

const turned = new Euler()
const turning = new Quaternion()

// A clip of three's from a clip of a figure's: a track of turns and a track of places for each bone that has
// them. One that loops is closed with its first moment again at its end
function clipOf(name: string, clip: Clip, figure: Figure): AnimationClip {
  const tracks: KeyframeTrack[] = []
  for (const [bone, keys] of Object.entries(clip.tracks)) {
    const at = figure.bones.find((one) => one.name === bone)
    if (!at) throw new Error(`The clip '${name}' moves '${bone}', which is no bone of the figure.`)
    if (keys.length === 0) continue
    const closed = clip.once ? keys : [...keys, { ...keys[0], at: 1 }]
    const times = closed.map((key) => key.at * clip.seconds)
    if (keys.some((key) => key.turn)) {
      const values: number[] = []
      for (const key of closed) {
        const [x, y, z] = key.turn ?? [0, 0, 0]
        turning.setFromEuler(turned.set(x, y, z))
        values.push(turning.x, turning.y, turning.z, turning.w)
      }
      tracks.push(new QuaternionKeyframeTrack(`${bone}.quaternion`, times, values))
    }
    if (keys.some((key) => key.move)) {
      const values: number[] = []
      for (const key of closed) {
        const [x, y, z] = key.move ?? [0, 0, 0]
        values.push(at.at[0] + x, at.at[1] + y, at.at[2] + z)
      }
      tracks.push(new VectorKeyframeTrack(`${bone}.position`, times, values))
    }
  }
  return new AnimationClip(name, clip.seconds, tracks)
}

// Stands a shape on a skeleton built from a figure. The shape holds the bones each vertex follows, as weigh
// gives them, and stands at rest as the figure does
export function stand(shape: BufferGeometry, material: NodeMaterial, figure: Figure): Stood {
  restOf(figure)
  const joints = figure.bones.map((bone) => {
    const joint = new Joint()
    joint.name = bone.name
    joint.position.set(bone.at[0], bone.at[1], bone.at[2])
    return joint
  })
  const mesh = new SkinnedMesh(shape, material)
  figure.bones.forEach((bone, place) => {
    const parent = bone.parent === undefined ? mesh : joints[figure.bones.findIndex((one) => one.name === bone.parent)]
    parent.add(joints[place])
  })
  const skeleton = new Skeleton(joints)
  mesh.bind(skeleton)

  const mixer = new AnimationMixer(mesh)
  const names = Object.keys(figure.clips)
  const clips = names.map((name) => clipOf(name, figure.clips[name], figure))
  const playing = clips.map((clip, place) => {
    const action = mixer.clipAction(clip)
    action.weight = place === 0 ? 1 : 0
    action.play()
    return action
  })
  const actions: Record<string, AnimationAction> = {}
  names.forEach((name, place) => (actions[name] = playing[place]))

  return {
    mesh,
    mixer,
    actions,
    pose(seconds) {
      // Each action is set to its own place in its clip, and the mixer is then stepped by no time at all: stepped
      // by the time itself it would count every turn of a loop and say so with an event it makes
      for (let place = 0; place < playing.length; place++) {
        const length = clips[place].duration
        const once = figure.clips[names[place]].once === true
        const into = Math.max(0, seconds)
        playing[place].time = length > 0 ? (once ? Math.min(into, length) : into % length) : 0
      }
      mixer.update(0)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(mesh)
      skeleton.dispose()
    },
  }
}

// Where a bone sits at rest in the figure's own frame, for a look that builds a shape about its figure's bones
export function restAt(figure: Figure, bone: string, out: Vector3): Vector3 {
  const place = figure.bones.findIndex((one) => one.name === bone)
  if (place < 0) throw new Error(`'${bone}' is no bone of the figure.`)
  const rest = restOf(figure)
  return out.set(rest[place * 3], rest[place * 3 + 1], rest[place * 3 + 2])
}
