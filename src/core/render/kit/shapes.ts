import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, Vector3 } from 'three/webgpu'
import { hash, keys } from '../../canvas/hash.ts'

// Shapes made in code that looks share, so that no look downloads a model and two looks that want the same
// trunk or the same rock make it one way. Each stands on its own origin with y up, as scattered scenery and a
// large piece take a shape. A shape is made finer or coarser by the numbers it is asked with, so a look builds
// the full form of a piece and a simpler one from the same maker

// Paints a shape one colour, a vertex at a time, so that shapes joined into one, or scattered under one
// material, keep colours of their own: the material is then made with vertexColors set. Writes the shape and
// gives it back
export function tint<G extends BufferGeometry>(shape: G, colour: string): G {
  const one = new Color(colour)
  const count = shape.getAttribute('position').count
  const colours = new Float32Array(count * 3)
  for (let vertex = 0; vertex < count; vertex++) one.toArray(colours, vertex * 3)
  shape.setAttribute('color', new BufferAttribute(colours, 3))
  return shape
}

// Joins shapes into one, each where it stands. What a shape holds for each vertex is kept where every one of
// them holds it, and left out otherwise. The parts are done with: none of them is drawn, so each is let go
export function join(parts: readonly BufferGeometry[]): BufferGeometry {
  const joined = new BufferGeometry()
  if (parts.length === 0) return joined
  const names = Object.keys(parts[0].attributes).filter((name) => parts.every((part) => part.hasAttribute(name) && part.getAttribute(name).itemSize === parts[0].getAttribute(name).itemSize))
  const vertices = parts.reduce((sum, part) => sum + part.getAttribute('position').count, 0)
  for (const name of names) {
    const size = parts[0].getAttribute(name).itemSize
    const values = new Float32Array(vertices * size)
    let at = 0
    for (const part of parts) {
      const from = part.getAttribute(name)
      for (let vertex = 0; vertex < from.count; vertex++) for (let item = 0; item < size; item++) values[at++] = from.getComponent(vertex, item)
    }
    joined.setAttribute(name, new BufferAttribute(values, size))
  }
  // A part with no list of corners is drawn three vertices to a triangle, in their order
  const corners: number[] = []
  let first = 0
  for (const part of parts) {
    const count = part.getAttribute('position').count
    const index = part.getIndex()
    if (index) for (let corner = 0; corner < index.count; corner++) corners.push(first + index.getX(corner))
    else for (let corner = 0; corner < count; corner++) corners.push(first + corner)
    first += count
  }
  joined.setIndex(corners)
  for (const part of parts) part.dispose()
  return joined
}

const at = new Vector3()

// A copy of a shape with its vertices moved: move is handed each vertex's place, to change, and its count. The
// copy keeps the shape's corners and everything else of each vertex, with its normals worked out again, so it
// serves as a pose of the shape it was made from
export function moved(shape: BufferGeometry, move: (place: Vector3, vertex: number) => void): BufferGeometry {
  const copy = shape.clone()
  const position = copy.getAttribute('position')
  for (let vertex = 0; vertex < position.count; vertex++) {
    at.fromBufferAttribute(position, vertex)
    move(at, vertex)
    position.setXYZ(vertex, at.x, at.y, at.z)
  }
  position.needsUpdate = true
  if (copy.hasAttribute('normal')) copy.computeVertexNormals()
  return copy
}

export interface Rock {
  // How wide it is, about; how tall against its width, 1 a ball and less a slab; and how rough, as the share of
  // its size by which its surface rises and falls
  readonly size?: number
  readonly squat?: number
  readonly rough?: number
  // How finely it is cut, from 0: each step up has four times the faces
  readonly detail?: number
  // Two rocks of one seed are the same rock
  readonly seed?: number
  // Its colour, painted on its vertices
  readonly colour?: string
}

// A rock: a ball cut into flat faces, each corner pushed in or out by a hash of where it lies, so that the faces
// that meet at a corner stay joined. It sits a little sunk into what it stands on. Like every shape here it
// holds a place, a normal and a colour for each vertex and nothing else, so that any of them are scattered
// together under one material, which is made with vertexColors set
export function rock(options: Rock = {}): BufferGeometry {
  const { size = 1, squat = 0.7, rough = 0.28, detail = 1, seed = 0, colour = '#7d7f86' } = options
  const shape = new IcosahedronGeometry(0.5, detail)
  const position = shape.getAttribute('position')
  for (let vertex = 0; vertex < position.count; vertex++) {
    at.fromBufferAttribute(position, vertex)
    // A corner is shared by several faces, each with a vertex of its own there: the hash is of the corner's
    // place, rounded, so every one of them moves alike
    const corner = Math.round(at.x * 64) * 7 + Math.round(at.y * 64) * 131 + Math.round(at.z * 64) * 1999
    at.multiplyScalar(1 + rough * (2 * hash(corner + seed * 4099, keys[1]) - 1))
    position.setXYZ(vertex, at.x * size, (at.y + 0.42) * squat * size, at.z * size)
  }
  shape.deleteAttribute('uv')
  shape.computeVertexNormals()
  return tint(shape, colour)
}

export interface Conifer {
  // How tall it is and how wide at its lowest boughs
  readonly height?: number
  readonly width?: number
  // How many cones its boughs are stacked in, and how many sides each cone and the trunk have
  readonly tiers?: number
  readonly sides?: number
  // The colours of its trunk and of its boughs, painted on its vertices
  readonly trunk?: string
  readonly boughs?: string
}

// A conifer: a trunk, and boughs as cones stacked one over another, each smaller than the one below, in its two
// colours
export function conifer(options: Conifer = {}): BufferGeometry {
  const { height = 5, width = 2.2, tiers = 3, sides = 8, trunk = '#5b4030', boughs = '#2f6b3c' } = options
  const bare = height * 0.22
  const parts: BufferGeometry[] = [tint(new CylinderGeometry(width * 0.06, width * 0.09, bare * 1.4, sides).translate(0, bare * 0.7, 0), trunk)]
  // Each cone starts part-way up the one below it and reaches further up, to the tree's top
  const rise = (height - bare) / (tiers + 1)
  for (let tier = 0; tier < tiers; tier++) {
    const foot = bare + rise * tier
    const tall = rise * 2
    const wide = (width / 2) * (1 - (0.62 * tier) / Math.max(1, tiers))
    parts.push(tint(new ConeGeometry(wide, tall, sides).translate(0, foot + tall / 2, 0), boughs))
  }
  const tree = join(parts)
  tree.deleteAttribute('uv')
  return tree
}
