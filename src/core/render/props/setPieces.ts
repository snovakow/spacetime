import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Vector3 } from 'three/webgpu'
import type { SetPieceState, World } from '../../rules/world.ts'
import type { MakeDrawer } from '../drawer.ts'
import type { StripFrame } from '../strip/shape.ts'
import type { Prop, PropSkin } from './skin.ts'

// The set pieces, drawn from the rules' own list. A level names each of its pieces, so a look gives a skin for
// each name, and this drawer builds the look's skin for each piece or the plain form in its place. A piece is
// drawn by its stage and by what is left of its act; one that a blocker riding ahead of the mass frees stands
// where that blocker is drawn, so that both keep step with the mass between two steps. A piece that a blocker
// frees is held by that blocker, its binding, and its skin is told how much of the binding is left, so that fire
// spent on the binding is seen to pay before it breaks

// How thick a plain piece is, as a share of a unit, and its size where its kind keeps none
const thickness = 0.6
const unknown = 1
// How far over the strip its hinge stands, so that no face of it lies in the strip's own surface
const lift = 0.01

// The plain piece: a slab as long as its patch along the strip and about as tall as the patch is wide, standing
// at the patch's right edge while it is armed, and tipping across onto its patch as its act runs out, to lie flat
// on it once done. It turns on its inner bottom edge, so that lying it rests on the strip and never sinks into
// it. Its kind keeps the patch's length in its first number and its width in its second
export const plainSetPieces: PropSkin<SetPieceState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  // Its hinge is the bottom edge it tips over, on the strip: it stands up from there, and is thick outward of it
  const geometry = new BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0)
  const material = new MeshStandardNodeMaterial({ color: context.palette.setPiece, roughness: 0.9 })
  const mesh = new InstancedMesh(geometry, material, room)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined

  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const thick = new Vector3()
  const tall = new Vector3()
  const matrix = new Matrix4()
  matrix.makeScale(0, 0, 0)
  for (let index = 0; index < room; index++) mesh.setMatrixAt(index, matrix)
  // What was last written of each, so that one that has not changed is not sent again: where its middle stands,
  // how far it has tipped, and its length and width
  const written = new Float64Array(room * 5).fill(NaN)

  function lay(index: number, s: number, x: number): void {
    const at = index * 5
    const tipped = written[at + 2]
    const length = written[at + 3]
    const width = written[at + 4]
    const angle = (Math.PI / 2) * tipped
    // The hinge stands a thickness in from the patch's right edge, so the slab standing fills the patch to that
    // edge, and lying fills it from its left edge to the hinge
    context.shape.frame(s, x + width / 2 - thickness, frame)
    frame.origin.addScaledVector(frame.up, lift)
    // Standing, its height is up and its thickness across; lying, its height points across to the left and its
    // thickness up
    tall.copy(frame.up).multiplyScalar(Math.cos(angle)).addScaledVector(frame.across, -Math.sin(angle)).multiplyScalar(Math.max(thickness, width - thickness))
    thick.copy(frame.across).multiplyScalar(Math.cos(angle)).addScaledVector(frame.up, Math.sin(angle)).multiplyScalar(thickness)
    matrix.makeBasis(thick, tall, frame.along.multiplyScalar(-length)).setPosition(frame.origin)
    mesh.setMatrixAt(index, matrix)
    mesh.instanceMatrix.needsUpdate = true
  }

  return {
    object: mesh,
    set(index, piece) {
      const tipped = 1 - Math.max(0, Math.min(1, piece.left))
      const length = piece.state[0] > 0 ? piece.state[0] : unknown
      const width = piece.state[1] > 0 ? piece.state[1] : unknown
      const at = index * 5
      if (written[at] === piece.s && written[at + 1] === piece.x && written[at + 2] === tipped && written[at + 3] === length && written[at + 4] === width) return
      written[at] = piece.s
      written[at + 1] = piece.x
      written[at + 2] = tipped
      written[at + 3] = length
      written[at + 4] = width
      lay(index, piece.s, piece.x)
    },
    move(index, s, x) {
      if (!Number.isNaN(written[index * 5 + 2])) lay(index, s, x)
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
  readonly prop: Prop<SetPieceState>
}

export const setPieces: MakeDrawer = (context) => {
  let world: World | null = null
  let dressed: Dressed[] = []
  let skins: Dressed[] = []
  // The pieces a blocker that rides frees, each with how far ahead of the mass that blocker rides
  let riding: number[] = []
  let ahead: number[] = []
  // The pieces that a blocker holds and whose skin is told of it, each with the blockers that hold it, by their
  // places in the rules' list, and every blocker's whole count as the level lays it
  let bound: number[] = []
  let holders: number[][] = []
  let whole: number[] = []

  function clear(): void {
    for (const one of dressed) {
      one.prop.object.removeFromParent()
      one.prop.dispose()
    }
    dressed = []
    skins = []
    riding = []
    ahead = []
    bound = []
    holders = []
    whole = []
    world = null
  }

  // Each piece as the last step left it, and then each held piece's skin told what is left of its binding: the
  // blocker's count over the count the level lays it with, as the plain blocker works out how far it sinks, and
  // the least of them where several hold one piece
  function write(): void {
    if (!world) return
    const list = world.setPieces
    for (let place = 0; place < list.length; place++) skins[place].prop.set(place, list[place])
    for (let at = 0; at < bound.length; at++) {
      const place = bound[at]
      const by = holders[at]
      let left = 1
      for (let each = 0; each < by.length; each++) {
        const blocker = world.blockers[by[each]]
        const laid = whole[by[each]]
        const share = blocker.broken || !(laid > 0) ? 0 : Math.max(0, Math.min(1, blocker.count / laid))
        if (share < left) left = share
      }
      skins[place].prop.bound?.(place, left)
    }
  }

  return {
    take(taken) {
      clear()
      const run = taken.run
      if (!run || run.world.setPieces.length === 0) return
      const look = context.look()
      const list = run.world.setPieces
      const play = run.level.play
      const data = play.setPieces ?? []
      const given = taken.look?.skins?.setPieces
      // Each piece is the level's own, so each has a skin of its own, with room for the whole list, and is handed
      // only its own piece at its place in the list
      skins = list.map((_, place) => {
        const id = data[place]?.id ?? String(place)
        const name = `skins.setPieces.${id}`
        const skin = taken.options.without === name || !given || !Object.hasOwn(given, id) ? undefined : given[id]
        let prop: Prop<SetPieceState> | null = null
        if (skin) {
          try {
            prop = skin(look, list.length)
          } catch (error) {
            context.events.failed(name, error)
          }
        }
        const one: Dressed = { name, plain: prop === null, prop: prop ?? plainSetPieces(look, list.length) }
        context.scene.add(one.prop.object)
        one.prop.show(list.length)
        dressed.push(one)
        return one
      })
      for (const blocker of play.blockers ?? []) {
        if (!blocker.rides) continue
        for (const place of blocker.frees?.setPieces ?? []) {
          if (place < 0 || place >= list.length || riding.includes(place)) continue
          riding.push(place)
          ahead.push(blocker.s)
        }
      }
      // Which blocker holds which piece is worked out here, once, so that a step makes nothing. A piece whose
      // skin does not ask to be told is left out, the plain one among them
      const blockers = play.blockers ?? []
      whole = run.world.blockers.map((blocker, index) => blockers[index]?.count ?? blocker.count)
      for (let place = 0; place < list.length; place++) {
        if (!skins[place].prop.bound) continue
        const by: number[] = []
        blockers.forEach((blocker, index) => {
          if (index < whole.length && blocker.frees?.setPieces?.includes(place)) by.push(index)
        })
        if (by.length === 0) continue
        bound.push(place)
        holders.push(by)
      }
      world = run.world
      write()
    },
    draw(frame) {
      if (!world) return
      if (frame.stepped) write()
      if (riding.length > 0) {
        const play = context.play
        const centre = play.centre.lastS + (play.centre.s - play.centre.lastS) * play.alpha
        for (let at = 0; at < riding.length; at++) {
          const place = riding[at]
          skins[place].prop.move?.(place, centre + ahead[at], world.setPieces[place].x)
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
