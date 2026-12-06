import { BoxGeometry, Color, DoubleSide, InstancedMesh, Matrix4, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Vector3 } from 'three/webgpu'
import type { BossState, World } from '../../rules/world.ts'
import type { MakeDrawer } from '../drawer.ts'
import type { StripFrame, StripShape } from '../strip/shape.ts'
import type { Prop, PropSkin } from './skin.ts'

// The bosses, met one after another: the one in play is drawn by the look's skin or plainly, and a fallen one is
// drawn no more. Over the boss in play stands a bar of what it has left of its health, which is this drawer's own
// and not the skin's, so every look shows it alike

// The plain figure's size: how wide, deep and tall it stands
const figure = { width: 1.6, depth: 1, height: 2.8 }
// The bar: how high over the strip it stands, how wide and tall it is, and how far its fill stands before its
// back, towards the rig, so that the two never fight for the same pixels
const bar = { height: 3.5, width: 2.4, tall: 0.22, before: 0.02 }

// The plain boss: a standing block, drawn while it has health
export const plainBoss: PropSkin<BossState> = (context, capacity) => {
  const room = Math.max(1, capacity)
  const geometry = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const material = new MeshStandardNodeMaterial({ color: context.palette.boss, roughness: 0.7 })
  const mesh = new InstancedMesh(geometry, material, room)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.raycast = () => undefined
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  matrix.makeScale(0, 0, 0)
  for (let index = 0; index < room; index++) mesh.setMatrixAt(index, matrix)
  // What was last written of each: where it stands, and whether it stands at all
  const written = new Float64Array(room * 3).fill(NaN)

  return {
    object: mesh,
    set(index, boss) {
      const standing = boss.health > 0 ? 1 : 0
      const at = index * 3
      if (written[at] === boss.s && written[at + 1] === boss.x && written[at + 2] === standing) return
      written[at] = boss.s
      written[at + 1] = boss.x
      written[at + 2] = standing
      context.shape.frame(boss.s, boss.x, frame)
      matrix.makeBasis(frame.across.multiplyScalar(figure.width * standing), frame.up.multiplyScalar(figure.height * standing), frame.along.multiplyScalar(-figure.depth * standing)).setPosition(frame.origin)
      mesh.setMatrixAt(index, matrix)
      mesh.instanceMatrix.needsUpdate = true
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

export const boss: MakeDrawer = (context) => {
  let world: World | null = null
  let prop: Prop<BossState> | null = null
  let plain = false
  // The boss last drawn, so that a fallen one is told once that it has fallen; and each boss's whole health
  let shown: BossState | null = null
  let full: number[] = []
  // The bar: its back and its fill, two places of one mesh, each laid from its left end
  let bars: InstancedMesh | null = null
  let barGeometry: PlaneGeometry | null = null
  let barMaterial: MeshBasicNodeMaterial | null = null
  // The strip's shape as the look in hand bends it, and its frame at a place
  let shape: StripShape | null = null
  const across: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const matrix = new Matrix4()
  // What the bar last showed: where its boss stood, and the share of health left, which is -1 while no bar shows
  const written = new Float64Array(3).fill(NaN)

  function clear(): void {
    if (prop) {
      prop.object.removeFromParent()
      prop.dispose()
    }
    bars?.removeFromParent()
    bars?.dispose()
    barGeometry?.dispose()
    barMaterial?.dispose()
    prop = null
    bars = null
    barGeometry = null
    barMaterial = null
    shown = null
    shape = null
    full = []
    world = null
    written.fill(NaN)
  }

  function layBar(place: number, s: number, x: number, share: number, before: number): void {
    if (!bars || !shape) return
    shape.frame(s, x, across)
    across.origin.addScaledVector(across.up, bar.height).addScaledVector(across.across, -bar.width / 2).addScaledVector(across.along, -before)
    matrix.makeBasis(across.across.multiplyScalar(bar.width * share), across.up.multiplyScalar(bar.tall), across.along.negate()).setPosition(across.origin)
    bars.setMatrixAt(place, matrix)
    bars.instanceMatrix.needsUpdate = true
  }

  function write(): void {
    if (!world || !prop) return
    const now = world.boss
    if (shown && shown !== now) prop.set(shown.index, shown)
    shown = now
    if (now) prop.set(now.index, now)
    const share = now ? Math.max(0, Math.min(1, now.health / (full[now.index] || 1))) : -1
    if (now && written[0] === now.s && written[1] === now.x && written[2] === share) return
    if (!now && written[2] === -1) return
    written[0] = now ? now.s : NaN
    written[1] = now ? now.x : NaN
    written[2] = share
    if (now) {
      layBar(0, now.s, now.x, 1, 0)
      layBar(1, now.s, now.x, share, bar.before)
    } else {
      matrix.makeScale(0, 0, 0)
      bars?.setMatrixAt(0, matrix)
      bars?.setMatrixAt(1, matrix)
      if (bars) bars.instanceMatrix.needsUpdate = true
    }
  }

  return {
    take(taken) {
      clear()
      const run = taken.run
      const data = run?.level.play.bosses ?? []
      if (!run || data.length === 0) return
      const look = context.look()
      shape = look.shape
      const given = taken.look && taken.options.without !== 'skins.boss' ? taken.look.skins?.boss : undefined
      plain = true
      if (given) {
        try {
          prop = given(look, data.length)
          plain = false
        } catch (error) {
          context.events.failed('skins.boss', error)
        }
      }
      prop ??= plainBoss(look, data.length)
      context.scene.add(prop.object)
      prop.show(data.length)
      full = data.map((one) => one.health)

      barGeometry = new PlaneGeometry(1, 1).translate(0.5, 0.5, 0)
      barMaterial = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
      bars = new InstancedMesh(barGeometry, barMaterial, 2)
      bars.frustumCulled = false
      bars.raycast = () => undefined
      // The back in the colour of what is gone, the fill in the boss's own; set now, so they are built with the rest
      bars.setColorAt(0, new Color(look.palette.remnant))
      bars.setColorAt(1, new Color(look.palette.boss))
      matrix.makeScale(0, 0, 0)
      bars.setMatrixAt(0, matrix)
      bars.setMatrixAt(1, matrix)
      context.scene.add(bars)

      world = run.world
      write()
    },
    draw(frame) {
      if (!world || !prop) return
      if (frame.stepped) write()
      prop.update?.()
    },
    count(out) {
      if (prop && plain) out.plain.push('skins.boss')
    },
    dispose: clear,
  }
}
