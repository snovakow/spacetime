import { Fn, attribute, cameraWorldMatrix, cos, float, mix, positionGeometry, select, sin, smoothstep, step, uv, vec4 } from 'three/tsl'
import { Color, DoubleSide, DynamicDrawUsage, InstancedInterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu'
import { tickLength } from '../rules/clock.ts'
import { cueKinds } from '../rules/cues.ts'
import type { CueKind, CueLog } from '../rules/cues.ts'
import type { MakeDrawer } from './drawer.ts'
import type { LookContext, Palette } from './look.ts'

// A spark is born of a cue, where the cue fell, and its motion is a function of the time since: nothing is kept
// of it but its birth. Every spark is made of motes, each an instance of one draw, and a mote's whole life is
// worked out in the vertex stage from the tick it was born in, so that a held tick always draws one picture and
// nothing is written for a spark after its birth

export interface SparkSkin {
  // A burst thrown outward, a ring that spreads on the strip, a column that rises, or a remnant: what was lost,
  // which greys and fades where it fell
  readonly shape: 'burst' | 'ring' | 'column' | 'remnant'
  // How many motes one spark throws, where its shape is made of motes
  readonly count?: number
  // The seconds it lasts
  readonly life?: number
  // How far it reaches, in the strip's units
  readonly size?: number
  // The colours it passes through from its birth to its end, each as CSS writes one. Three are kept of a longer
  // list: its first, its middle and its last
  readonly colours?: readonly string[]
}

// The plain sparks, by the kind of cue each is born of, in the palette's colours. A kind with none here throws
// no spark unless a look gives it one
const plainSparks = (palette: Palette): Readonly<Partial<Record<CueKind, SparkSkin>>> => ({
  hit: { shape: 'burst', count: 3, life: 0.22, size: 0.45, colours: [palette.shot, palette.threat] },
  kill: { shape: 'remnant', life: 0.8, size: 0.3, colours: [palette.threat, palette.remnant] },
  loss: { shape: 'remnant', count: 3, life: 0.9, size: 0.3, colours: [palette.unit, palette.remnant] },
  break: { shape: 'burst', count: 16, life: 0.6, size: 2, colours: [palette.text, palette.blocker, palette.remnant] },
  gate: { shape: 'ring', life: 0.4, size: 1.8, colours: [palette.gate] },
  pickup: { shape: 'column', life: 0.45, size: 1.2, colours: [palette.pickup] },
  turn: { shape: 'ring', life: 0.9, size: 5, colours: [palette.text] },
})

// What a skin leaves out: the motes of a burst and of any other shape, the seconds, and the reach
const some = { burst: 6, other: 1, life: 0.5, size: 1 }
// How many motes there is room for. The oldest give way to the newest
const room = 4096
// The floats a mote takes: where its cue fell, s and x, the tick it fell in, and a number of its own, 0 to 1;
// its shape, its life in ticks, its reach, and its turn about its spark, 0 to 1; then its three colours, with
// the mass's centre at its birth beside the first and how far off its cue it lies beside the second
const stride = 20
const shapes: readonly SparkSkin['shape'][] = ['burst', 'ring', 'column', 'remnant']
// How high over the strip a burst starts, how far over it a spark that lies on it is laid, the size of a
// burst's mote as a share of its reach, and a column's width as one
const burstFrom = 0.35
const lift = 0.04
const moteShare = 0.2
const columnShare = 0.3

// The motes' buffer, sent in part. As the crowd's rows are, it keeps one range for good, since three empties
// the list of ranges after every sending
class Motes extends InstancedInterleavedBuffer {
  readonly data: Float32Array
  readonly sent = { start: 0, count: 0 }
  constructor() {
    const data = new Float32Array(room * stride)
    super(data, stride)
    this.data = data
    this.setUsage(DynamicDrawUsage)
    this.updateRanges.push(this.sent)
  }
  override clearUpdateRanges(): void {}
}

// One kind of cue's sparks as they are thrown: the skin's numbers made ready, so that a cue only copies them
interface Ready {
  readonly name: string
  readonly plain: boolean
  readonly shape: number
  readonly count: number
  // In ticks
  readonly life: number
  readonly size: number
  readonly first: Color
  readonly mid: Color
  readonly last: Color
}

// A number from 0 to 1 that four others fix, so that a mote's own number is the same on every load
function scatter(a: number, b: number, c: number, d: number): number {
  const mixed = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + d * 4.581) * 43758.5453
  return mixed - Math.floor(mixed)
}

export const sparks: MakeDrawer = (context) => {
  const motes = new Motes()
  const data = motes.data
  const geometry = new PlaneGeometry(1, 1)
  geometry.setAttribute('sparkAt', new InterleavedBufferAttribute(motes, 4, 0))
  geometry.setAttribute('sparkHow', new InterleavedBufferAttribute(motes, 4, 4))
  geometry.setAttribute('sparkFirst', new InterleavedBufferAttribute(motes, 4, 8))
  geometry.setAttribute('sparkMid', new InterleavedBufferAttribute(motes, 4, 12))
  geometry.setAttribute('sparkLast', new InterleavedBufferAttribute(motes, 4, 16))
  let material: MeshBasicNodeMaterial | null = null
  const mesh = new Mesh<PlaneGeometry, MeshBasicNodeMaterial>(geometry)
  mesh.count = 0
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.raycast = () => undefined
  // Over what stands on the strip, and under the labels
  mesh.renderOrder = 5

  const play = context.play
  let cues: CueLog | null = null
  const ready: (Ready | null)[] = cueKinds.map(() => null)
  // The run's cues are read on from here; the motes thrown since the run was taken up; and the tick after which
  // none of them lives
  let heard = 0
  let thrown = 0
  let ends = -1

  // The one material of every mote. A mote's place is its cue's, moved by its shape as its life goes: a burst's
  // flies outward and hops, facing the camera; a ring spreads flat on the strip; a column rises from it; and a
  // remnant lies where it fell
  function dress(look: LookContext, stand: boolean): MeshBasicNodeMaterial {
    const nodes = look.nodes
    const at = attribute('sparkAt', 'vec4')
    const how = attribute('sparkHow', 'vec4')
    const first = attribute('sparkFirst', 'vec4')
    const mid = attribute('sparkMid', 'vec4')
    const last = attribute('sparkLast', 'vec4')
    // The instant drawn lies between the last two ticks, and a cue fell at the first of them
    const age = nodes.tick.sub(1).add(nodes.alpha).sub(at.z)
    const through = age.div(how.y).clamp(0, 1)
    const lives = step(0, age).mul(step(age, how.y))
    const isBurst = how.x.lessThan(0.5)
    const isRing = how.x.lessThan(1.5)
    const isColumn = how.x.lessThan(2.5)

    const made = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
    made.positionNode = Fn(() => {
      const corner = positionGeometry.xy
      const fading = through.oneMinus()
      const eased = fading.mul(fading).oneMinus()
      const angle = how.w.mul(Math.PI * 2)
      // A mote that is not alive is drawn with no size. In a stand the scene is carried with the mass, so a
      // spark is carried as far as the mass has come since its birth, and lies where it fell
      const size = how.z.mul(lives)
      const s = stand ? at.x.add(nodes.centre.x.sub(first.w)) : at.x

      const out = size.mul(eased)
      const hop = size.mul(through.mul(fading)).mul(at.w.add(0.5).mul(2))
      const dot = size.mul(moteShare).mul(fading)
      const burst = look.shape
        .placeNode(s.add(cos(angle).mul(out)), at.y.add(sin(angle).mul(out)), hop.add(burstFrom))
        .add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(corner.x.mul(dot)))
        .add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(corner.y.mul(dot)))

      const wide = select(isRing, size.mul(eased), size).mul(2)
      const flat = look.shape.placeNode(s.add(cos(angle).mul(mid.w)).add(corner.y.mul(wide)), at.y.add(sin(angle).mul(mid.w)).add(corner.x.mul(wide)), float(lift))

      const frame = look.shape.frameNode(s, at.y)
      const column = frame.origin.add(frame.across.mul(corner.x.mul(size).mul(columnShare).mul(fading))).add(frame.up.mul(corner.y.add(0.5).mul(size).mul(eased)))

      return select(isBurst, burst, select(isRing, flat, select(isColumn, column, flat)))
    })()

    // What of its quad a mote fills: a disc, a ring's band, or a bar that thins as it rises
    const centre = uv().sub(0.5)
    const radius = centre.length().mul(2)
    const disc = smoothstep(0.6, 1, radius).oneMinus()
    const ringBand = smoothstep(0.6, 0.75, radius).mul(smoothstep(0.9, 1, radius).oneMinus())
    const bar = smoothstep(0.15, 0.5, centre.x.abs()).oneMinus().mul(uv().y.oneMinus())
    made.colorNode = mix(mix(first.rgb, mid.rgb, through.mul(2).clamp(0, 1)), last.rgb, through.mul(2).sub(1).clamp(0, 1))
    made.opacityNode = select(isBurst, disc, select(isRing, ringBand, select(isColumn, bar, disc)))
      .mul(through.oneMinus())
      .mul(lives)
    return made
  }

  // A skin's numbers made ready to copy
  function prepare(name: string, skin: SparkSkin, plain: boolean, fallback: string): Ready {
    const colours = skin.colours && skin.colours.length > 0 ? skin.colours : [fallback]
    return {
      name,
      plain,
      shape: shapes.indexOf(skin.shape),
      count: Math.max(1, Math.min(room, Math.round(skin.count ?? (skin.shape === 'burst' ? some.burst : some.other)))),
      life: Math.max(1, Math.ceil((skin.life ?? some.life) / tickLength)),
      size: skin.size ?? some.size,
      first: new Color(colours[0]),
      mid: colours.length === 2 ? new Color(colours[0]).lerp(new Color(colours[1]), 0.5) : new Color(colours[Math.floor((colours.length - 1) / 2)]),
      last: new Color(colours[colours.length - 1]),
    }
  }

  // A cue of the run: its kind's spark is thrown where it fell, each mote written once. A cue whose spark would
  // be over by now throws none
  const hear = (kind: CueKind, s: number, x: number, _amount: number, tick: number): void => {
    const one = ready[cueKinds.indexOf(kind)]
    if (!one || play.tick - 1 - tick > one.life) return
    // The mass's centre at the instant the spark is born, which is where it stood before the step the cue fell
    // in, when the cue is read as soon as it falls
    const carried = play.centre.lastS
    for (let mote = 0; mote < one.count; mote++) {
      const to = (thrown % room) * stride
      const own = scatter(tick, s, x, mote)
      data[to] = s
      data[to + 1] = x
      data[to + 2] = tick
      data[to + 3] = own
      data[to + 4] = one.shape
      data[to + 5] = one.life
      data[to + 6] = one.size
      data[to + 7] = (mote + own) / one.count
      data[to + 8] = one.first.r
      data[to + 9] = one.first.g
      data[to + 10] = one.first.b
      data[to + 11] = carried
      data[to + 12] = one.mid.r
      data[to + 13] = one.mid.g
      data[to + 14] = one.mid.b
      // A remnant of several motes lies scattered about where its cue fell, and any other shape starts on it
      data[to + 15] = one.shape === 3 && one.count > 1 ? one.size * (0.5 + own) : 0
      data[to + 16] = one.last.r
      data[to + 17] = one.last.g
      data[to + 18] = one.last.b
      thrown += 1
    }
    if (tick + one.life > ends) ends = tick + one.life
  }

  function clear(): void {
    mesh.removeFromParent()
    mesh.count = 0
    mesh.visible = false
    material?.dispose()
    material = null
    cues = null
    ready.fill(null)
    heard = 0
    thrown = 0
    ends = -1
  }

  return {
    take(taken) {
      // Every spark is thrown anew from the run's own log, so a look taken up part way through a run shows the
      // sparks that still live in it
      clear()
      const run = taken.run
      if (!run) return
      const look = context.look()
      const given = taken.look?.skins?.sparks
      const plain = plainSparks(look.palette)
      for (let kind = 0; kind < cueKinds.length; kind++) {
        const name = `skins.sparks.${cueKinds[kind]}`
        const own = taken.options.without === name ? undefined : given?.[cueKinds[kind]]
        const skin = own ?? plain[cueKinds[kind]]
        ready[kind] = skin ? prepare(name, skin, !own, look.palette.text) : null
      }
      material = dress(look, run.level.play.stand === true)
      mesh.material = material
      cues = run.cues
      context.scene.add(mesh)
    },
    draw(frame) {
      if (!cues) return
      if (frame.stepped) {
        const from = thrown
        heard = cues.read(heard, hear)
        const wrote = thrown - from
        if (wrote > 0) {
          // The motes written are one run of the buffer, unless they came round its end, when all of it is sent
          const start = from % room
          const whole = start + wrote > room
          motes.sent.start = whole ? 0 : start * stride
          motes.sent.count = whole ? room * stride : wrote * stride
          motes.needsUpdate = true
        }
      }
      // Nothing is drawn once the last spark thrown is over
      const live = play.tick - 1 <= ends
      mesh.visible = live
      mesh.count = live ? Math.min(thrown, room) : 0
    },
    count(out) {
      for (const one of ready) if (one?.plain) out.plain.push(one.name)
    },
    dispose() {
      clear()
      geometry.dispose()
    },
  }
}
