import { Fn, attribute, cameraWorldMatrix, float, mix, normalLocal, positionLocal, vec4 } from 'three/tsl'
import { DynamicDrawUsage, Group, InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, Mesh } from 'three/webgpu'
import type { BufferGeometry, MeshBasicNodeMaterial, NodeMaterial, PlaneGeometry } from 'three/webgpu'
import type { Crowd, World } from '../../rules/world.ts'
import type { MakeDrawer } from '../drawer.ts'
import type { LookContext } from '../look.ts'
import { createMark, disposeMark } from '../rig.ts'
import { band } from './bands.ts'
import type { Banded } from './bands.ts'
import { createImpostor } from './impostor.ts'
import type { Impostor } from './impostor.ts'
import { createPoser } from './morph.ts'
import type { Poser } from './morph.ts'
import { plainBodies, plainPickups, plainShots, plainUnits } from './plain.ts'
import type { CrowdShape, CrowdSkin, InstanceNodes } from './skin.ts'
import { createSquads } from './squad.ts'
import type { Squads } from './squad.ts'

// The crowd drawer draws every crowd the rules hold: the mass's units, the bodies of each of the level's cast,
// the shots and the pickups. Each skin is drawn in batches, one instanced draw for a band of its rows, and a
// crowd moves only through the buffers of its batches: when a step is taken the rows' places are written, where
// each stood a tick ago and where it stands, and the vertex stage mixes the two and lays the shape on the strip

// The floats a row takes in a batch's buffer: where it stood and where it stands, s and x each; its phase, its
// strength, its type and one to spare; and its four numbers of state
const stride = 12

// The colour and the size of the drawer's own mark of the proofs, a dot at the first unit it draws
const dotColour = '#ffff00'
const dotPixels = 9

// A batch's rows as the renderer holds them. Only the rows drawn are sent, as one range. three empties a
// buffer's list of ranges after every sending, which would have a range made anew at every step, so this buffer
// keeps its one range for good
class Rows extends InstancedInterleavedBuffer {
  readonly data: Float32Array
  readonly sent = { start: 0, count: 0 }
  constructor(capacity: number) {
    const data = new Float32Array(capacity * stride)
    super(data, stride)
    this.data = data
    this.setUsage(DynamicDrawUsage)
    this.updateRanges.push(this.sent)
  }
  override clearUpdateRanges(): void {}
}

// One instanced draw: a mesh, and the rows it draws
interface Batch {
  readonly mesh: Mesh<BufferGeometry, NodeMaterial> | InstancedMesh<BufferGeometry, NodeMaterial>
  readonly rows: Rows
  readonly capacity: number
}

// One skin as it is drawn: its batches, and the rows of its crowd that it draws
interface Dressed {
  // Its name among the look's things, and whether the plain form stands in for it
  readonly name: string
  readonly plain: boolean
  readonly near: Batch
  readonly middle: Batch | null
  readonly far: Batch | null
  readonly impostor: Impostor | null
  readonly squads: Squads | null
  readonly squadBatches: readonly Batch[]
  readonly squadCounts: Uint32Array
  readonly poser: Poser | null
  // The phase of each instance of the near batch, in the order the batch draws them
  readonly phases: Float32Array
  // The rows it draws, sorted into the bands, and how many there are
  readonly list: Uint32Array
  count: number
  readonly banded: Banded
  // The shapes this drawer had the skin make, which it takes down itself
  readonly shapes: readonly CrowdShape[]
}

// The skins of one sort of row: the skin itself, and a second for the rows whose mark is set, where it has one
interface Cast {
  readonly dressed: Dressed
  readonly marked: Dressed | null
}

export const crowd: MakeDrawer = (context) => {
  const { play, nodes, events } = context
  const group = new Group()
  group.matrixAutoUpdate = false
  context.scene.add(group)

  // What a shader knows of the instance it draws. They read a geometry's own attributes by name, so the same
  // nodes serve every batch
  const placed = attribute('crowdPlace', 'vec4')
  const own = attribute('crowdOwn', 'vec4')
  const instance: InstanceNodes = {
    last: placed.xy,
    now: placed.zw,
    place: mix(placed.xy, placed.zw, nodes.alpha),
    phase: own.x,
    strength: own.y,
    type: own.z,
    state: attribute('crowdState', 'vec4'),
  }

  let look: LookContext | null = null
  let world: World | null = null
  let bands = true
  let units: Cast | null = null
  let shots: Cast | null = null
  let pickups: Cast | null = null
  // The bodies' skins by the place of each of the level's cast, which is a body's type
  let bodies: (Cast | undefined)[] = []
  let all: Dressed[] = []
  let dot: Mesh<PlaneGeometry, MeshBasicNodeMaterial> | null = null

  // Gives a geometry the buffer its instances are read from
  function bind(geometry: BufferGeometry, rows: Rows): void {
    geometry.setAttribute('crowdPlace', new InterleavedBufferAttribute(rows, 4, 0))
    geometry.setAttribute('crowdOwn', new InterleavedBufferAttribute(rows, 4, 4))
    geometry.setAttribute('crowdState', new InterleavedBufferAttribute(rows, 4, 8))
  }

  // Has a material lay its shape on the strip: the skin's motion moves a vertex in the shape's own frame, and
  // the instance's place sets that frame down. A shape stands in the strip's frame there, its normal with it,
  // and a card is turned to face the camera
  function lay(material: NodeMaterial, skin: CrowdSkin, card: boolean, within: LookContext): void {
    material.positionNode = Fn((builder) => {
      const local = (skin.motion ? skin.motion(instance, within) : positionLocal).toVar()
      const frame = within.shape.frameNode(instance.place.x, instance.place.y)
      if (card) return frame.origin.add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(local.x)).add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(local.y))
      if (builder.geometry.hasAttribute('normal')) {
        const normal = normalLocal.toVar()
        normalLocal.assign(frame.across.mul(normal.x).add(frame.up.mul(normal.y)).sub(frame.along.mul(normal.z)))
      }
      return frame.origin.add(frame.across.mul(local.x)).add(frame.up.mul(local.y)).sub(frame.along.mul(local.z))
    })()
  }

  // A draw of a shape, with room for so many rows. A mesh that is to be posed is an instanced mesh, which is
  // what holds a pose for each instance; any other is a mesh that draws its count
  function batch(geometry: BufferGeometry, material: NodeMaterial, capacity: number, posed: boolean): Batch {
    const rows = new Rows(capacity)
    bind(geometry, rows)
    const mesh = posed ? new InstancedMesh(geometry, material, capacity) : new Mesh(geometry, material)
    return adopt(mesh, rows, capacity)
  }

  function adopt(mesh: Batch['mesh'], rows: Rows, capacity: number): Batch {
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.raycast = () => undefined
    group.add(mesh)
    return { mesh, rows, capacity }
  }

  function dress(name: string, skin: CrowdSkin, plain: boolean, capacity: number, within: LookContext): Dressed {
    // What is made for the skin, held so that a skin that fails part way leaves nothing behind
    const shapes: CrowdShape[] = []
    const batches: Batch[] = []
    let impostor: Impostor | null = null
    let squads: Squads | null = null
    const shaped = (shape: CrowdShape): CrowdShape => {
      shapes.push(shape)
      lay(shape.material, skin, shape.card === true, within)
      return shape
    }
    const held = (one: Batch): Batch => {
      batches.push(one)
      return one
    }
    try {
      const full = shaped(skin.near(within, instance))
      const near = held(batch(full.geometry, full.material, capacity, skin.poses !== undefined))
      const simpler = skin.middle ? shaped(skin.middle(within, instance)) : null
      const middle = simpler ? held(batch(simpler.geometry, simpler.material, capacity, false)) : null

      // The far band's sprite, the squads and the poses come from their own files, each handed what was built
      impostor = createImpostor(context, skin, full, instance)
      if (impostor) lay(impostor.material, skin, impostor.card === true, within)
      const far = impostor ? held(batch(impostor.geometry, impostor.material, capacity, false)) : null
      squads = createSquads(context, skin, full)
      const squadBatches = (squads?.meshes ?? []).map((mesh) => {
        const rows = new Rows(capacity)
        bind(mesh.geometry, rows)
        lay(mesh.material, skin, false, within)
        return held(adopt(mesh, rows, capacity))
      })
      const poser = near.mesh instanceof InstancedMesh ? createPoser(near.mesh, skin, within) : null

      return {
        name,
        plain,
        near,
        middle,
        far,
        impostor,
        squads,
        squadBatches,
        squadCounts: new Uint32Array(squadBatches.length),
        poser,
        phases: new Float32Array(capacity),
        list: new Uint32Array(capacity),
        count: 0,
        banded: { near: 0, middle: 0, far: 0, each: 1 },
        shapes,
      }
    } catch (error) {
      for (const one of batches) {
        one.mesh.removeFromParent()
        if (one.mesh instanceof InstancedMesh) one.mesh.dispose()
      }
      for (const shape of shapes) {
        shape.geometry.dispose()
        shape.material.dispose()
      }
      impostor?.dispose()
      squads?.dispose()
      throw error
    }
  }

  // The skin a look gives under a name, drawn in its own form, or the plain one where the look gives none, where
  // the options ask for the plain one, or where the look's could not be built
  function cast(name: string, given: CrowdSkin | undefined, plain: CrowdSkin, capacity: number, without: string | null, within: LookContext): Cast {
    // A skin with its marked one, or neither: where the marked one fails, the skin is taken down with it
    const one = (skin: CrowdSkin, isPlain: boolean): Cast => {
      const dressed = dress(name, skin, isPlain, capacity, within)
      try {
        return { dressed, marked: skin.marked ? dress(name, skin.marked, isPlain, capacity, within) : null }
      } catch (error) {
        undress(dressed)
        throw error
      }
    }
    let made: Cast | null = null
    if (given && without !== name) {
      try {
        made = one(given, false)
      } catch (error) {
        events.failed(name, error)
      }
    }
    made ??= one(plain, true)
    all.push(made.dressed)
    if (made.marked) all.push(made.marked)
    return made
  }

  function undress(dressed: Dressed): void {
    for (const one of [dressed.near, dressed.middle, dressed.far, ...dressed.squadBatches]) {
      if (!one) continue
      one.mesh.removeFromParent()
      if (one.mesh instanceof InstancedMesh) one.mesh.dispose()
    }
    for (const shape of dressed.shapes) {
      shape.geometry.dispose()
      shape.material.dispose()
    }
    dressed.impostor?.dispose()
    dressed.squads?.dispose()
    dressed.poser?.dispose()
  }

  function clear(): void {
    for (const dressed of all) undress(dressed)
    all = []
    units = shots = pickups = null
    bodies = []
    if (dot) disposeMark(dot)
    dot = null
  }

  // Writes some of a skin's rows into a batch, from the rules' arrays, and has the batch draw that many
  function fill(to: Batch, rows: Crowd, list: Uint32Array, from: number, count: number, phases: Float32Array | null): void {
    const data = to.rows.data
    const drawn = Math.min(count, to.capacity)
    for (let place = 0; place < drawn; place++) {
      const row = list[from + place]
      const at = place * stride
      const phase = rows.phase[row]
      data[at] = rows.lastS[row]
      data[at + 1] = rows.lastX[row]
      data[at + 2] = rows.s[row]
      data[at + 3] = rows.x[row]
      data[at + 4] = phase
      data[at + 5] = rows.strength[row]
      data[at + 6] = rows.type[row]
      data[at + 8] = rows.state[row * 4]
      data[at + 9] = rows.state[row * 4 + 1]
      data[at + 10] = rows.state[row * 4 + 2]
      data[at + 11] = rows.state[row * 4 + 3]
      if (phases) phases[place] = phase
    }
    to.mesh.count = drawn
    if (drawn > 0) {
      to.rows.sent.count = drawn * stride
      to.rows.needsUpdate = true
    }
  }

  // Sorts a skin's rows into the bands and writes each band's batch: the squads first, then the rest of the
  // near band, the middle band and the far. Where the skin has no simpler shape the middle band is drawn in the
  // near one, and where it has no sprite the far band is not drawn
  function write(dressed: Dressed, rows: Crowd, within: LookContext): void {
    const banded = dressed.banded
    if (bands) band(rows, dressed.list, dressed.count, context.drawers.rig.s, within.quality, banded)
    else {
      banded.near = dressed.count
      banded.middle = 0
      banded.far = 0
      banded.each = 1
    }
    let from = 0
    let near = banded.near
    if (dressed.squads) {
      dressed.squads.pick(rows, dressed.list, near, dressed.squadCounts)
      for (let squad = 0; squad < dressed.squadBatches.length; squad++) {
        fill(dressed.squadBatches[squad], rows, dressed.list, from, dressed.squadCounts[squad], null)
        from += dressed.squadCounts[squad]
        near -= dressed.squadCounts[squad]
      }
    }
    const full = dressed.middle ? near : near + banded.middle
    fill(dressed.near, rows, dressed.list, from, full, dressed.phases)
    from += full
    if (dressed.middle) {
      fill(dressed.middle, rows, dressed.list, from, banded.middle, null)
      from += banded.middle
    }
    if (dressed.far) fill(dressed.far, rows, dressed.list, from, banded.far, null)
  }

  // Deals a crowd's rows out to the skins that draw them: by type where each type has a skin of its own, as the
  // bodies of each cast do, and to a second skin where a row's mark is set
  function deal(rows: Crowd, casts: readonly (Cast | undefined)[], byType: boolean, within: LookContext): void {
    for (let place = 0; place < casts.length; place++) {
      const one = casts[place]
      if (!one) continue
      one.dressed.count = 0
      if (one.marked) one.marked.count = 0
    }
    for (let row = 0; row < rows.count; row++) {
      const one = casts[byType ? rows.type[row] : 0]
      if (!one) continue
      const to = one.marked && rows.state[row * 4 + 2] !== 0 ? one.marked : one.dressed
      if (to.count < to.list.length) to.list[to.count++] = row
    }
    for (let place = 0; place < casts.length; place++) {
      const one = casts[place]
      if (!one) continue
      write(one.dressed, rows, within)
      if (one.marked) write(one.marked, rows, within)
    }
  }

  // A list of one, kept so that none is made in a frame
  const single: (Cast | undefined)[] = [undefined]
  function dealAll(rows: Crowd, one: Cast | null, within: LookContext): void {
    if (!one) return
    single[0] = one
    deal(rows, single, false, within)
  }

  return {
    take(taken) {
      clear()
      look = null
      world = null
      const run = taken.run
      if (!run) return
      const within = context.look()
      look = within
      const held = run.world
      world = held
      bands = taken.options.bands
      const skins = taken.look?.skins
      const without = taken.options.without

      units = cast('skins.units', skins?.units, plainUnits, held.units.capacity, without, within)
      bodies = Object.keys(run.level.play.cast ?? {}).map((id) => cast(`skins.bodies.${id}`, skins?.bodies?.[id] ?? skins?.bodies?.default, plainBodies, held.bodies.capacity, without, within))
      shots = cast('skins.shots', skins?.shots, plainShots, held.shots.capacity, without, within)
      pickups = cast('skins.pickups', skins?.pickups, plainPickups, held.pickups.capacity, without, within)

      // The first unit drawn, as a dot placed through the very buffer and vertex stage that place the units
      if (taken.options.debug) {
        dot = createMark(dotColour, dotPixels, 'dot', 2, within.shape.placeNode(instance.place.x, instance.place.y, float(0)))
        dot.geometry.setAttribute('crowdPlace', new InterleavedBufferAttribute(units.dressed.near.rows, 4, 0))
        dot.count = 0
        group.add(dot)
      }
    },
    draw(frame) {
      if (!look || !world) return
      if (frame.stepped) {
        dealAll(world.units, units, look)
        deal(world.bodies, bodies, true, look)
        dealAll(world.shots, shots, look)
        dealAll(world.pickups, pickups, look)
        if (dot && units) dot.count = Math.min(1, units.dressed.near.mesh.count)
      }
      for (let place = 0; place < all.length; place++) {
        const dressed = all[place]
        if (dressed.poser) dressed.poser.pose(dressed.near.mesh.count, dressed.phases, play)
        if (dressed.squads) dressed.squads.pose(play)
      }
    },
    count(out) {
      tally(out.instances.units, units)
      for (const one of bodies) tally(out.instances.bodies, one ?? null)
      tally(out.instances.shots, shots)
      tally(out.instances.pickups, pickups)
      for (const dressed of all) {
        if (dressed.plain && !out.plain.includes(dressed.name)) out.plain.push(dressed.name)
        for (const one of dressed.squadBatches) if (one.mesh.count > 0) out.squads += 1
        if (dressed.squads && dressed.squads.spread > out.motion.squad) out.motion.squad = dressed.squads.spread
      }
      // How far apart the phases of the units drawn near stand: none where there is one unit, and all but the
      // whole of a cycle where there are many
      if (units) {
        const drawn = units.dressed.near.mesh.count
        let low = 1
        let high = 0
        for (let place = 0; place < drawn; place++) {
          const phase = units.dressed.phases[place]
          if (phase < low) low = phase
          if (phase > high) high = phase
        }
        out.motion.near = drawn > 0 ? high - low : 0
      }
    },
    dispose() {
      clear()
      look = null
      world = null
      group.removeFromParent()
    },
  }
}

// Adds what one sort of row draws in each band to a crowd's count
function tally(out: [near: number, middle: number, far: number], one: Cast | null): void {
  if (!one) return
  for (const dressed of [one.dressed, one.marked]) {
    if (!dressed) continue
    out[0] += dressed.banded.near
    out[1] += dressed.banded.middle
    out[2] += dressed.far ? dressed.banded.far : 0
  }
}
