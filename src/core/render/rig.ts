import { Fn, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, modelWorldMatrix, positionGeometry, screenSize, vec3, vec4 } from 'three/tsl'
import { Matrix4, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { tickLength } from '../rules/clock.ts'
import type { CueKind } from '../rules/cues.ts'
import type { Run } from '../rules/run.ts'
import { hazardAt } from '../rules/world.ts'
import type { MakeDrawer, RigDrawer } from './drawer.ts'
import type { StripFrame, StripShape } from './strip/shape.ts'

// The rig is the camera. It sits behind the mass and above it in the strip's own frame, and looks down the strip
// towards its far end: it pitches, and never yaws against the strip, so the far end is always up the picture.
// Where it stands is worked out afresh from the run at the instant drawn. From one frame to the next it keeps
// the fastest it has swung and the depth of the mass as it has followed it, and both move only as the game's
// own time does, so a run that is held draws one picture for as long as it is held

const degrees = Math.PI / 180

// The pose while the mass heads for the far end, measured from the rear of the mass: how far off the rig
// stands, how high it stands as an angle up from the strip, and how far down it looks. The mass sits low in the
// picture, with the road ahead above it
const before = { distance: 11.3, elevation: 45, pitch: 24 }
// The pose once a run back has turned, measured from the middle of the mass: further towards the strip's near
// end and higher, so that the mass is near the middle of the picture, the road back below it and what follows
// above
const after = { distance: 38, elevation: 24, pitch: 31 }
// The ticks the rig takes to ease from the one to the other. The eased step's rate peaks at one and a half
// times its mean, so the widest of the two angles' changes, 21 degrees, swings at 21 a second at the most
const easeTicks = 90

// The angle of view up the picture on a screen wider than tall, in degrees, and the widest it opens on a tall
// one, where the rig also stands further off until the strip fits across the picture
const view = 50
const tallView = 65
// What is kept clear beside the strip when it is fitted across the picture
const margin = 0.6
// How much further off the rig stands for each unit of the mass's half depth
const grow = 0.025
// The most the depth the rig goes by changes in a second, in the strip's units. The depth measured drops at
// once when a gate sets new units down at the centre and when a mass that turns folds through itself, and comes
// back within the second: followed no faster than this, neither moves the rig
const settle = 1
// How far across the strip the rig follows the mass: all the way would hold the mass still and swing the
// strip's walls, and none would let the mass leave a tall picture
const follow = 0.4
// How far along the strip the rig ever shows, and its clip planes
const reach = 160
const clip = { near: 0.3, far: 900 }
// A front is kept in view from this far behind the mass, by drawing the rig back along its own line of sight
// by no more than the second number
const frontReach = 20
const frontPull = 16

// The kinds of cue that shake the rig, and how far each does, in the strip's units
const shakers: readonly CueKind[] = ['loss', 'hit', 'strike', 'break', 'collapse']
const shakeFar: readonly number[] = [0.1, 0.04, 0.16, 0.12, 0.2]
// How long a shake takes to fade, in seconds, and how fast it shakes, in turns a second
const shakeFade = 0.14
const shakeRate = 13

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

// A mark of the proofs: a cross or a dot that faces the camera and keeps its size in the picture wherever it
// stands, drawn over everything in a colour nothing else has. It stands where the mesh is placed, or, where an
// anchor is given, at that place as the vertex stage works it out
export function createMark(colour: string, pixels: number, form: 'cross' | 'dot', order: number, anchor?: Node<'vec3'>): Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  const material = new MeshBasicNodeMaterial({ color: colour, depthTest: false, depthWrite: false, fog: false, transparent: true })
  material.positionNode = Fn(() => {
    const world = anchor ?? modelWorldMatrix.mul(vec4(0, 0, 0, 1)).xyz
    const depth = cameraViewMatrix.mul(vec4(world, 1)).z.negate()
    // The length in the world of one pixel of the picture, at that depth
    const pixel = depth.mul(2).div(cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y.mul(screenSize.y))
    const offset = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(positionGeometry.x).add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(positionGeometry.y)).mul(pixel.mul(pixels))
    return (anchor ?? vec3(0, 0, 0)).add(offset)
  })()
  material.maskNode = form === 'cross' ? positionGeometry.x.abs().lessThan(0.07).or(positionGeometry.y.abs().lessThan(0.07)) : positionGeometry.xy.length().lessThan(0.5)
  const mesh = new Mesh(new PlaneGeometry(1, 1), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 1e6 + order
  mesh.raycast = () => undefined
  return mesh
}

export function disposeMark(mark: Mesh<PlaneGeometry, MeshBasicNodeMaterial>): void {
  mark.removeFromParent()
  mark.geometry.dispose()
  mark.material.dispose()
}

// Where each number the rig keeps stands in its array: where it stands along the strip, the stretch in the
// picture, its yaw and pitch, the fastest it has swung, the seconds of road ahead, the furthest it has shaken,
// the instant last drawn in ticks, which is no number where the frame before drew another run, and half the
// depth of the mass as the rig has followed it
const at = { s: 0, near: 1, far: 2, yaw: 3, pitch: 4, fastest: 5, ahead: 6, shaken: 7, drawn: 8, depth: 9 } as const

// The colour and the size of the rig's own mark, the cross at the mass's centre
const crossColour = '#ff00ff'
const crossPixels = 25

export const rig: MakeDrawer<RigDrawer> = (context) => {
  const { camera, scene, play } = context
  const frame: StripFrame = { origin: new Vector3(), across: new Vector3(), up: new Vector3(), along: new Vector3() }
  const basis = new Matrix4()
  const forward = new Vector3()
  const upward = new Vector3()
  const toFar = new Vector3()
  // The way the rig looks, and the way it stands off the mass's centre along the strip and above it, each in
  // the strip's own frame, as they were at the frame before: what the fastest swing is measured against. How
  // far the mass stands across from the rig is left out of it, since that is the player's steering
  const looks = new Vector3()
  const stands = new Vector3()
  const lastLooks = new Vector3()
  const lastStands = new Vector3()

  let run: Run | null = null
  let shape: StripShape | null = null
  let still = false
  let fronts: number[] = []
  let cross: Mesh<PlaneGeometry, MeshBasicNodeMaterial> | null = null

  // What the rig keeps and gives out. The numbers are kept in one array, and not in variables of this function,
  // since a number with a fraction that is written to such a variable is made anew on the heap at every write,
  // and these are written in every frame
  const kept = new Float64Array(10)
  kept[at.far] = reach
  kept[at.drawn] = NaN

  // Half the depth of the mass along the strip, as twice the mean of how far its units stand from its centre,
  // which it is for a mass spread evenly: the place of the rearmost would jump as one unit is lost
  function halfDepth(alpha: number, centreS: number): number {
    if (!run) return 0
    const units = run.world.units
    if (units.count === 0) return 0
    let sum = 0
    for (let row = 0; row < units.count; row++) sum += Math.abs(units.lastS[row] + (units.s[row] - units.lastS[row]) * alpha - centreS)
    return (2 * sum) / units.count
  }

  // How far the nearest front behind the mass stands from its centre, or Infinity where none comes
  function frontGap(centreS: number): number {
    if (!run || run.world.heading !== 1) return Infinity
    let gap = Infinity
    for (let front = 0; front < fronts.length; front++) {
      const hazard = run.world.hazards[fronts[front]]
      if (hazard.stage !== 'warning' && hazard.stage !== 'striking') continue
      const behind = centreS - hazard.s
      if (behind >= 0 && behind < gap) gap = behind
    }
    return gap
  }

  return {
    get s() {
      return kept[at.s]
    },
    get near() {
      return kept[at.near]
    },
    get far() {
      return kept[at.far]
    },
    take(taken) {
      if (taken.run !== run) {
        kept[at.fastest] = 0
        kept[at.shaken] = 0
        kept[at.drawn] = NaN
      }
      run = taken.run
      shape = context.look().shape
      still = taken.options.reduceMotion
      fronts = []
      if (run) {
        const hazards = run.world.hazards
        for (let place = 0; place < hazards.length; place++) if (hazardAt(run.level.play, place)?.kind === 'front') fronts.push(place)
      }
      if (camera instanceof PerspectiveCamera) {
        camera.near = clip.near
        camera.far = clip.far
        camera.updateProjectionMatrix()
      }
      if (taken.options.debug && !cross) {
        cross = createMark(crossColour, crossPixels, 'cross', 1)
        scene.add(cross)
      } else if (!taken.options.debug && cross) {
        disposeMark(cross)
        cross = null
      }
    },
    draw() {
      if (!shape) return
      const alpha = play.alpha
      const centre = play.centre
      const centreS = centre.lastS + (centre.s - centre.lastS) * alpha
      const centreX = centre.lastX + (centre.x - centre.lastX) * alpha
      // The instant drawn lies between the last two ticks
      const drawn = play.tick - 1 + alpha
      const world = run ? run.world : null
      const turned = world && world.turned >= 0 ? smooth((drawn - world.turned - 1) / easeTicks) : 0

      // The picture's shape sets the angle of view, and how far off the strip fits across it
      const aspect = camera instanceof PerspectiveCamera ? camera.aspect : 1
      const landscape = Math.tan((view / 2) * degrees)
      const half = aspect >= 1 ? landscape : Math.min(Math.tan((tallView / 2) * degrees), landscape / aspect)
      if (camera instanceof PerspectiveCamera) {
        const fov = (2 * Math.atan(half)) / degrees
        if (Math.abs(camera.fov - fov) > 1e-4) {
          camera.fov = fov
          camera.updateProjectionMatrix()
        }
      }
      const width = run ? run.level.play.strip.width : 8
      const fit = Math.max(1, (width / 2 + margin) / (before.distance * half * aspect))
      // The depth follows what is measured by no more than its rate allows for the game's time since the frame
      // before, and takes it whole on a run's first frame and where a run has begun again
      const passed = (drawn - kept[at.drawn]) * tickLength
      const measured = halfDepth(alpha, centreS)
      const depth = passed >= 0 ? kept[at.depth] + Math.max(-settle * passed, Math.min(settle * passed, measured - kept[at.depth])) : measured
      kept[at.depth] = depth

      let distance = lerp(before.distance, after.distance, turned) * fit * (1 + grow * depth)
      const elevation = lerp(before.elevation, after.elevation, turned) * degrees
      const down = lerp(before.pitch, after.pitch, turned) * degrees
      // Before a turn the pose is measured from the rear of the mass, and after it from its middle
      const aim = centreS - depth * (1 - turned)
      let back = distance * Math.cos(elevation)
      let height = distance * Math.sin(elevation)

      // A front that comes up behind the mass is kept in the bottom of the picture: the rig draws back along
      // its own line of sight by as much as brings the front's line onto the picture's bottom edge
      const gap = frontGap(centreS)
      if (gap < frontReach) {
        const lower = down + Math.atan(half)
        const bottom = aim - back + (lower < Math.PI / 2 ? height / Math.tan(lower) : 0)
        const short = bottom - (centreS - gap - 0.5)
        const gained = Math.cos(down) - (lower < Math.PI / 2 ? Math.sin(down) / Math.tan(lower) : 0)
        if (short > 0 && gained > 0) {
          const pull = Math.min(frontPull, short / gained) * smooth((frontReach - gap) / (frontReach * 0.25))
          back += pull * Math.cos(down)
          height += pull * Math.sin(down)
          distance += pull
        }
      }

      // Where the rig stands on the strip, and its frame there
      const s = aim - back
      kept[at.s] = s
      const x = centreX * follow
      shape.frame(s, x, frame)
      forward.copy(frame.along).multiplyScalar(Math.cos(down)).addScaledVector(frame.up, -Math.sin(down))
      upward.copy(frame.up).multiplyScalar(Math.cos(down)).addScaledVector(frame.along, Math.sin(down))
      camera.position.copy(frame.origin).addScaledVector(frame.up, height)

      // A shake moves the rig off its place and turns it nowhere. It is a function of the time since the cue
      if (!still) {
        let since = Infinity
        let strength = 0
        for (let kind = 0; kind < shakers.length; kind++) {
          const ticks = play.since(shakers[kind])
          if (ticks < since) {
            since = ticks
            strength = shakeFar[kind]
          }
        }
        const seconds = (since - 1 + alpha) * tickLength
        if (seconds >= 0 && seconds < shakeFade * 6) {
          const swing = strength * Math.exp(-seconds / shakeFade)
          const sideways = swing * Math.sin(seconds * shakeRate * Math.PI * 2)
          const upways = swing * 0.6 * Math.sin(seconds * shakeRate * 1.31 * Math.PI * 2)
          camera.position.addScaledVector(frame.across, sideways).addScaledVector(frame.up, upways)
          kept[at.shaken] = Math.max(kept[at.shaken], Math.hypot(sideways, upways))
        }
      }

      camera.quaternion.setFromRotationMatrix(basis.makeBasis(frame.across, upward, toFar.copy(forward).negate()))
      camera.updateMatrixWorld()

      // What a check reads, taken back from the camera as it now stands and not from the numbers above
      camera.getWorldDirection(toFar)
      looks.set(toFar.dot(frame.across), toFar.dot(frame.up), toFar.dot(frame.along))
      kept[at.yaw] = Math.atan2(looks.x, looks.z) / degrees
      kept[at.pitch] = Math.asin(Math.max(-1, Math.min(1, -looks.y))) / degrees
      stands.set(0, height, s - centreS).normalize()
      if (passed > 0 && passed < 0.25) {
        const swung = Math.max(looks.angleTo(lastLooks), stands.angleTo(lastStands)) / degrees / passed
        if (swung > kept[at.fastest]) kept[at.fastest] = swung
      }
      lastLooks.copy(looks)
      lastStands.copy(stands)
      kept[at.drawn] = drawn

      // The stretch of the strip in the picture: from where its bottom edge meets the strip to where its top
      // edge does, or to where sight ends, and never further than the rig shows
      const lower = down + Math.atan(half)
      const upper = down - Math.atan(half)
      const near = lower < Math.PI / 2 ? s + height / Math.tan(lower) : s
      const far = Math.max(near, Math.min(upper > 1e-3 ? s + height / Math.tan(upper) : Infinity, s + reach, centreS + play.sight))
      kept[at.near] = near
      kept[at.far] = far
      if (run) {
        const strip = run.level.play.strip
        const seen = play.heading === 1 ? Math.min(far, strip.length) - centreS : centreS - Math.max(near, 0)
        kept[at.ahead] = Math.max(0, seen) / run.level.play.speed
      } else kept[at.ahead] = 0

      if (cross) {
        cross.visible = run !== null
        shape.place(centreS, centreX, 0, cross.position)
      }
    },
    count(out) {
      out.rig.yaw = kept[at.yaw]
      out.rig.pitch = kept[at.pitch]
      out.rig.fastest = kept[at.fastest]
      out.rig.ahead = kept[at.ahead]
      out.shake = kept[at.shaken]
    },
    dispose() {
      if (cross) disposeMark(cross)
      cross = null
      run = null
      shape = null
    },
  }
}
