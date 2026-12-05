import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu'
import type { BlockerState, World } from '../../rules/world.ts'
import type { MakeDrawer } from '../drawer.ts'
import type { Label } from '../labels.ts'
import type { StripFrame } from '../strip/shape.ts'
import type { Prop, PropSkin } from './skin.ts'

// The blockers, drawn from the rules' own list. A level names how each of its blockers is drawn, so a look gives
// a skin for each name, and this drawer builds one for every name the level uses, or the plain form in its
// place. Over each blocker stands its remaining count, which is this drawer's to write and not the skin's

// How deep a plain barricade is along the strip, how tall it stands whole, and the share of that it still has
// when it is all but spent
const depth = 0.5
const height = 1.3
const least = 0.3
// How high over the strip a blocker's count stands, and a factor on its size
const countAt = { height: 1.95, scale: 1.2 }

// The plain blocker: a barricade across its width, which sinks as its count is worn down and is gone once it
// breaks
export const plainBlockers: PropSkin<BlockerState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const material = new MeshStandardNodeMaterial({ color: context.palette.blocker, roughness: 0.85 })
  const mesh = new InstancedMesh(geometry, material, room)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined

  const blockers = context.level?.play.blockers
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  // A place of the list this skin was never handed is drawn with no size
  matrix.makeScale(0, 0, 0)
  for (let index = 0; index < room; index++) mesh.setMatrixAt(index, matrix)
  // What was last written of each blocker, so that one that has not changed is not sent again: where it stands,
  // and how tall
  const written = new Float64Array(room * 3).fill(NaN)

  function lay(index: number, s: number, x: number, tall: number): void {
    if (written[index * 3] === s && written[index * 3 + 1] === x && written[index * 3 + 2] === tall) return
    written[index * 3] = s
    written[index * 3 + 1] = x
    written[index * 3 + 2] = tall
    const width = tall > 0 ? (blockers?.[index]?.width ?? 1) : 0
    context.shape.frame(s, x, frame)
    matrix.makeBasis(frame.across.multiplyScalar(width), frame.up.multiplyScalar(tall), frame.along.multiplyScalar(-depth)).setPosition(frame.origin)
    mesh.setMatrixAt(index, matrix)
    mesh.instanceMatrix.needsUpdate = true
  }

  return {
    object: mesh,
    set(index, blocker) {
      const whole = blockers?.[index]?.count ?? blocker.count
      const share = whole > 0 ? Math.max(0, Math.min(1, blocker.count / whole)) : 0
      lay(index, blocker.s, blocker.x, blocker.broken ? 0 : height * (least + (1 - least) * share))
    },
    move(index, s, x) {
      const tall = written[index * 3 + 2]
      if (!Number.isNaN(tall)) lay(index, s, x, tall)
    },
    show(count) {
      mesh.count = count
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
}

// One skin as it is built: its name among the look's things, whether the plain form stands in for it, and what
// it draws with
interface Dressed {
  readonly name: string
  readonly plain: boolean
  readonly prop: Prop<BlockerState>
}

export const blockers: MakeDrawer = (context) => {
  let world: World | null = null
  let dressed: Dressed[] = []
  // For each blocker of the list, the skin that draws it and the label over it
  let skins: Dressed[] = []
  let counts: Label[] = []
  // The blockers that ride ahead of the mass, each with how far ahead
  let riding: number[] = []
  let ahead: number[] = []
  // The count each label last said, so that a label is written only when its blocker's count changes
  let said = new Float64Array(0)

  function clear(): void {
    for (const one of dressed) {
      one.prop.object.removeFromParent()
      one.prop.dispose()
    }
    for (const label of counts) label.free()
    dressed = []
    skins = []
    counts = []
    riding = []
    ahead = []
    world = null
  }

  // Each blocker as the last step left it: its skin is told, and its label says what is left of it
  function write(): void {
    if (!world) return
    const list = world.blockers
    for (let place = 0; place < list.length; place++) {
      const blocker = list[place]
      skins[place].prop.set(place, blocker)
      const label = counts[place]
      const left = blocker.broken ? 0 : Math.ceil(blocker.count)
      if (said[place] !== left) {
        said[place] = left
        label.number(left)
        label.show(left > 0 ? 1 : 0, countAt.scale)
      }
      label.place(blocker.s, blocker.x, countAt.height)
    }
  }

  return {
    take(taken) {
      clear()
      const run = taken.run
      if (!run || run.world.blockers.length === 0) return
      const look = context.look()
      const list = run.world.blockers
      const data = run.level.play.blockers ?? []
      const given = taken.look?.skins?.blockers
      // A skin is built once for each name the level uses, with room for the whole list, and is handed only the
      // blockers that name it, each at its own place in the list
      skins = list.map((_, place) => {
        const id = data[place]?.skin ?? 'default'
        const name = `skins.blockers.${id}`
        const built = dressed.find((one) => one.name === name)
        if (built) return built
        const skin = taken.options.without === name ? undefined : (given?.[id] ?? given?.default)
        let prop: Prop<BlockerState> | null = null
        if (skin) {
          try {
            prop = skin(look, list.length)
          } catch (error) {
            context.events.failed(name, error)
          }
        }
        const one: Dressed = { name, plain: prop === null, prop: prop ?? plainBlockers(look, list.length) }
        context.scene.add(one.prop.object)
        one.prop.show(list.length)
        dressed.push(one)
        return one
      })
      counts = list.map(() => context.drawers.labels.add())
      said = new Float64Array(list.length).fill(NaN)
      for (let place = 0; place < list.length; place++) {
        const one = data[place]
        if (!one?.rides) continue
        riding.push(place)
        ahead.push(one.s)
      }
      world = run.world
      write()
    },
    draw(frame) {
      if (!world) return
      if (frame.stepped) write()
      // A blocker that rides is placed from the mass's centre as it is drawn, and its label with it, so that
      // both keep step with the mass between two steps
      if (riding.length > 0) {
        const play = context.play
        const centre = play.centre.lastS + (play.centre.s - play.centre.lastS) * play.alpha
        for (let at = 0; at < riding.length; at++) {
          const place = riding[at]
          const blocker = world.blockers[place]
          skins[place].prop.move?.(place, centre + ahead[at], blocker.x)
          counts[place].place(centre + ahead[at], blocker.x, countAt.height)
        }
      }
      for (let at = 0; at < dressed.length; at++) dressed[at].prop.update?.()
    },
    count(out) {
      for (const one of dressed) if (one.plain) out.plain.push(one.name)
    },
    dispose: clear,
  }
}
