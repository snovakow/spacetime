import type { Camera, Object3D, Scene, WebGPURenderer } from 'three/webgpu'
import type { SequencePlay } from '../game/sequence.ts'
import { tickLength } from '../rules/clock.ts'
import { cueKinds } from '../rules/cues.ts'
import type { CueKind } from '../rules/cues.ts'
import type { Shown } from '../rules/kind.ts'
import type { Run } from '../rules/run.ts'
import type { Strip } from '../rules/strip.ts'
import { onWebGPU } from './backend.ts'
import { crowd } from './crowd/drawer.ts'
import { drawerNames } from './drawer.ts'
import type { Drawer, DrawerTable, Drawers, Frame, StageContext, Taken } from './drawer.ts'
import { createFlashRule } from './flash.ts'
import type { FlashRule } from './flash.ts'
import { createPlayNodes } from './kit/nodes.ts'
import { labels } from './labels.ts'
import type { Look, LookContext, PlayView } from './look.ts'
import { paletteOf } from './looks/plain.ts'
import { pipeline } from './pipeline.ts'
import { popups } from './popups.ts'
import { blockers } from './props/blockers.ts'
import { boss } from './props/boss.ts'
import { gates } from './props/gates.ts'
import { hazards } from './props/hazards.ts'
import { setPieces } from './props/setPieces.ts'
import { walls } from './props/walls.ts'
import { qualityOf } from './quality.ts'
import type { Tier } from './quality.ts'
import { strips } from './registry.ts'
import { rig } from './rig.ts'
import { scene as sceneDrawer } from './scene.ts'
import { shadows } from './shadows.ts'
import { sparks } from './sparks.ts'
import type { StripShape } from './strip/shape.ts'
import { tableau } from './tableau.ts'
import { keeps } from './keep.ts'
import { createTiles, tilesFor } from './tiles.ts'
import type { LaidTiles } from './tiles.ts'

// The stage draws the picture. It is made for a renderer, a scene and a camera, is handed the run, a sequence, a
// look and its options as they change, and takes up what it was handed at the start of its next frame. It is
// plain TypeScript: nothing here knows React. The run in play is not the stage's, so a run outlives its stage

// What the stage tells whoever made it
export interface StageEvents {
  // What it was handed is built and has been drawn once, by the look's id, or 'plain'. A run that has not begun
  // is built whole before this is said, so whoever moves the run waits for it
  ready(look: string): void
  // Something of the look could not be built, by its name, and its plain form stands in
  failed(part: string, error: unknown): void
}

// A name, in failed, in what is counted as drawn plain and in the option without: a part's key in the look, with
// a dot for one inside its skins, its tiles or its pipeline, as backdrop, skins.units, skins.bodies.soldier,
// tiles.ridges and pipeline.streaks are

export interface StageOptions {
  tier: Tier
  // Whether the crowd is sorted into bands. Without them every instance is drawn in its near shape
  bands: boolean
  // Whether motion is stilled: no flash and no shake
  reduceMotion: boolean
  // Whether the marks that prove the drawing are drawn: a cross at the mass's centre, and what else a drawer adds
  debug: boolean
  // Whether each tile's seam and loop are measured as it is built
  measure: boolean
  // One thing of the look drawn plain, by its name
  without: string | null
}

// What a check reads of the stage. Each drawer fills its own part, and a part that nothing fills yet stays as
// emptyCounts makes it
export interface DrawCounts {
  // The draws of a frame, and the squads among them
  draws: number
  squads: number
  // The instances drawn, by crowd and by band
  instances: Record<'units' | 'bodies' | 'shots' | 'pickups', [near: number, middle: number, far: number]>
  // What the renderer holds
  geometries: number
  textures: number
  textureBytes: number
  // The names of what was drawn plain
  plain: string[]
  // The spread of the phases of motion, 0 to 1, in the units' near band, and within a squad of bodies
  motion: { near: number; squad: number }
  // The worst over the look's tiles, or -1 where they were not measured
  seam: number
  loop: number
  // The most flashes let through in any one second
  flashes: number
  // The furthest the rig has moved off its place by a shake
  shake: number
  // The rig against the strip's own frame, in degrees; the fastest its pose has swung in any frame, in degrees a
  // second, a shake left out; and the strip in view ahead of the mass along its heading, in seconds at the
  // level's speed
  rig: { yaw: number; pitch: number; fastest: number; ahead: number }
  // The mass's sight, and the row of the picture where it ends, or -1 where sight has no end
  sight: number
  sightRow: number
  // The look's large pieces, by the level of detail each stands at
  lod: [full: number, simpler: number]
}

// Counts with nothing counted, for a check to hand the stage
export function emptyCounts(): DrawCounts {
  return {
    draws: 0,
    squads: 0,
    instances: { units: [0, 0, 0], bodies: [0, 0, 0], shots: [0, 0, 0], pickups: [0, 0, 0] },
    geometries: 0,
    textures: 0,
    textureBytes: 0,
    plain: [],
    motion: { near: 0, squad: 0 },
    seam: -1,
    loop: -1,
    flashes: 0,
    shake: 0,
    rig: { yaw: 0, pitch: 0, fastest: 0, ahead: 0 },
    sight: Infinity,
    sightRow: -1,
    lod: [0, 0],
  }
}

export interface Stage {
  setRun(run: Run | null): void
  // Drawn while no run is
  setSequence(play: SequencePlay | null): void
  // null draws plain. The variant is one of the look's own by its id, and its first where none is named
  setLook(look: Look | null, variant?: string | null): void
  setOptions(options: StageOptions): void
  // Takes up what was handed since the last frame, then draws one frame at the clock of what it draws. A run
  // taken up before its first tick is built first, over a few frames in which nothing is drawn
  render(): void
  // Writes over every part of out
  counts(out: DrawCounts): void
  dispose(): void
}

// Every drawer of the stage, a maker under each name. This is the only file that imports one
const table: DrawerTable = { rig, scene: sceneDrawer, shadows, crowd, gates, walls, blockers, hazards, setPieces, boss, sparks, popups, tableau, labels, pipeline }

// The strip a look is drawn on where no level is in play
const noStrip: Strip = Object.freeze({ length: 1, width: 8, walls: [] })
const nothingCarried: readonly Shown[] = Object.freeze([])

type Writable<T> = { -readonly [Key in keyof T]: T[Key] }

export function createStage(renderer: WebGPURenderer, scene: Scene, camera: Camera, events: StageEvents): Stage {
  const webgpu = onWebGPU(renderer)

  // What was handed since the last frame, and what the drawers have taken up
  const noted = { run: null as Run | null, sequence: null as SequencePlay | null, look: null as Look | null, variant: null as string | null }
  const options: StageOptions = { tier: 'full', bands: true, reduceMotion: false, debug: false, measure: false, without: null }
  const taken: Writable<Taken> = { run: null, sequence: null, look: null, variant: null, options }
  // Whether something was handed that the drawers have not taken up, which is so before the first frame
  let handed = true
  // Whether a frame has been drawn since the drawers last took something up
  let fresh = false
  // Whether what was taken up is being built ahead of a run's first tick. Nothing is drawn while it is, and
  // what is handed meanwhile waits to be taken up
  let building = false
  // The builds begun, so that one that ends once the stage has begun another, or is gone, changes nothing
  let builds = 0
  // What a build found hidden, and what it found would be left out where it stands out of the picture
  const hidden: Object3D[] = []
  const culled: Object3D[] = []

  // The view of what is in play, one object for the stage's life, and the same view as uniforms
  const centre = { s: 0, x: 0, lastS: 0, lastX: 0 }
  // The tick each kind of cue last fired at, or a tick before any
  const fired = new Float64Array(cueKinds.length).fill(-1)
  const view: Writable<PlayView> = {
    tick: 0,
    alpha: 0,
    time: 0,
    pace: 1,
    count: 0,
    progress: 0,
    centre,
    sight: Infinity,
    shield: 0,
    spread: 1,
    flow: 1,
    heading: 1,
    flash: 0,
    since(kind) {
      const at = fired[cueKinds.indexOf(kind)]
      return at < 0 ? Infinity : view.tick - at
    },
  }
  const uniforms = createPlayNodes()

  let shape: StripShape = strips.flat.shape({ kind: 'flat' }, noStrip, strips.flat.tuning)
  let tiles: LaidTiles | null = null
  let rule: FlashRule = createFlashRule(false)
  // The run and the motion setting the rule in hand was made for
  let ruleRun: Run | null = null
  let ruleStill = false
  let look: LookContext | null = null
  // The run's cues are read on from here
  let heard = 0
  let lastTick = NaN
  let draws = 0

  const context: StageContext = {
    renderer,
    scene,
    camera,
    webgpu,
    events,
    play: view,
    nodes: uniforms.nodes,
    look() {
      if (!look) throw new Error('The look is read before anything was taken up.')
      return look
    },
    get drawers() {
      return drawers
    },
  }
  // Each is made in the list's order, and none reads another while it is being made
  const drawers: Drawers = {
    rig: table.rig(context),
    scene: table.scene(context),
    shadows: table.shadows(context),
    crowd: table.crowd(context),
    gates: table.gates(context),
    walls: table.walls(context),
    blockers: table.blockers(context),
    hazards: table.hazards(context),
    setPieces: table.setPieces(context),
    boss: table.boss(context),
    sparks: table.sparks(context),
    popups: table.popups(context),
    tableau: table.tableau(context),
    labels: table.labels(context),
    pipeline: table.pipeline(context),
  }
  const list: readonly Drawer[] = drawerNames.map((name) => drawers[name])
  // The last drawer that presents the picture, where one does
  const presenter = list.findLast((drawer) => drawer.present !== undefined)
  const frame: Writable<Frame> = { tick: 0, alpha: 0, stepped: true }

  // A cue of the run in play: when its kind last fired, and the flash the look asks for at it
  const hear = (kind: CueKind, _s: number, _x: number, _amount: number, tick: number): void => {
    fired[cueKinds.indexOf(kind)] = tick
    const ask = taken.look?.flash?.[kind]
    if (ask) rule.ask(ask, tick)
  }

  // Takes up what was handed: the strip's shape and the look's context are made anew, the look's tiles where they
  // no longer serve, and every drawer builds what it draws
  function take(): void {
    handed = false
    fresh = true
    if (taken.run !== noted.run) {
      heard = 0
      fired.fill(-1)
      lastTick = NaN
    }
    taken.run = noted.run
    taken.sequence = noted.run ? null : noted.sequence
    taken.look = noted.look
    taken.variant = noted.variant
    const run = taken.run
    const level = run ? run.level : null

    shape.dispose()
    // A stand is drawn flat whatever its look names, and so is a look that names a kind of strip not built yet
    const named = level?.play.stand ? undefined : taken.look?.strip
    const kind = named ? strips[named.kind] : strips.flat
    if (named && !kind.built) events.failed('strip', new Error(`The strip '${named.kind}' is not built yet.`))
    shape = kind.built ? kind.shape(named ?? { kind: 'flat' }, level ? level.play.strip : noStrip, kind.tuning) : strips.flat.shape({ kind: 'flat' }, level ? level.play.strip : noStrip, strips.flat.tuning)

    const quality = qualityOf(options.tier)
    const palette = paletteOf(taken.look, taken.variant)
    // The flash rule is kept while the run and the motion setting are the same, so that what is taken up in
    // play, a tier or a look, forgets no flash: one still fading goes on fading, and the next waits its turn
    if (run !== ruleRun || options.reduceMotion !== ruleStill) {
      ruleRun = run
      ruleStill = options.reduceMotion
      rule = createFlashRule(ruleStill)
    }
    // The tiles laid are kept in the same way while what their making reads stands, so that a retry, or a new run in
    // the same look, makes none of them: none is baked or warmed again. Their mode and sizes are settled at a
    // level's start, a run taken up before it has moved or no run, so that a tier that changes in play leaves them
    // as they were made until the next run begins. A set made again is made at the tier in hand
    const kept = tiles
    const laid = kept && keeps(kept.made, tilesFor(taken, quality), run) ? kept : createTiles(context, taken, palette, quality)
    tiles = laid
    look = {
      renderer,
      webgpu,
      tier: options.tier,
      quality,
      reduceMotion: options.reduceMotion,
      palette,
      level,
      shape,
      tiles: laid,
      play: view,
      nodes: uniforms.nodes,
      cues: run ? run.cues : null,
      get carried() {
        return run ? run.shows() : nothingCarried
      },
    }
    fill(true)
    for (let place = 0; place < list.length; place++) list[place].take(taken)
    // A set made again lets the last one go only now, once every drawer has taken down what read it
    if (kept && kept !== laid) kept.dispose()
  }

  // Makes one thing of the scene something a build reaches, and notes how it was. A light is left as it is,
  // since one more of them would change what every lit material is built for
  const reveal = (object: Object3D): void => {
    if ('isLight' in object) return
    if (!object.visible) {
      object.visible = true
      hidden.push(object)
    }
    if (object.frustumCulled) {
      object.frustumCulled = false
      culled.push(object)
    }
  }

  // Builds everything the scene holds before a run's first tick. The renderer builds a material at the first
  // draw of what wears it, and in play that is a frame that stalls: the first shot's, the first gate's. So each
  // thing in the scene is handed to the renderer's own build here, what a drawer keeps hidden until it is wanted
  // and what stands out of the picture among them, with nothing drawn. The renderer notes what it will build as
  // the call is made and builds it over the frames that follow, so each thing is put back as it was at once
  function build(): void {
    const mine = ++builds
    building = true
    scene.traverse(reveal)
    const built = renderer.compileAsync(scene, camera)
    for (const object of hidden) object.visible = false
    for (const object of culled) object.frustumCulled = true
    hidden.length = 0
    culled.length = 0
    const done = (): void => {
      if (mine === builds) building = false
    }
    // What could not be built ahead is built as it is first drawn, as it would have been
    built.then(done, (error: unknown) => {
      done()
      console.warn('What the run draws could not be built before its first tick, and is built as it is first drawn:', error)
    })
  }

  // Fills the view from the clock in play: what follows the clock at every frame, and the rest when a step was
  // taken
  function fill(stepped: boolean): void {
    const run = taken.run
    const sequence = taken.sequence
    if (run) {
      const world = run.world
      view.tick = run.tick
      view.alpha = Math.max(0, Math.min(1, run.alpha))
      // The instant drawn lies between the last two ticks
      view.time = Math.max(0, world.time - (1 - view.alpha) * tickLength * world.pace)
      if (stepped) {
        view.pace = world.pace
        view.count = world.count
        view.progress = run.progress
        centre.s = world.centre.s
        centre.x = world.centre.x
        centre.lastS = world.centre.lastS
        centre.lastX = world.centre.lastX
        view.sight = world.sight
        view.shield = world.shield
        view.spread = world.spread
        view.flow = world.flow
        view.heading = world.heading
        heard = run.cues.read(heard, hear)
      }
      view.flash = rule.at(view.tick, view.alpha)
      return
    }
    view.tick = sequence ? sequence.tick : 0
    view.alpha = sequence ? Math.max(0, Math.min(1, sequence.alpha)) : 0
    view.time = Math.max(0, (view.tick - 1 + view.alpha) * tickLength)
    view.pace = 1
    view.count = sequence ? sequence.tableau.count : 0
    view.progress = 0
    centre.s = centre.x = centre.lastS = centre.lastX = 0
    view.sight = Infinity
    view.shield = 0
    view.spread = sequence ? sequence.tableau.spread : 1
    view.flow = 1
    view.heading = 1
    view.flash = 0
  }

  return {
    setRun(run) {
      noted.run = run
      handed = true
    },
    setSequence(play) {
      noted.sequence = play
      handed = true
    },
    setLook(given, variant = null) {
      noted.look = given
      noted.variant = variant
      handed = true
    },
    setOptions(given) {
      options.tier = given.tier
      options.bands = given.bands
      options.reduceMotion = given.reduceMotion
      options.debug = given.debug
      options.measure = given.measure
      options.without = given.without
      handed = true
    },
    render() {
      if (building) return
      const took = handed
      if (took) take()
      const clock = taken.run ?? taken.sequence
      const tick = clock ? clock.tick : 0
      const stepped = took || tick !== lastTick
      lastTick = tick
      if (!took) fill(stepped)
      uniforms.write(view)
      frame.tick = view.tick
      frame.alpha = view.alpha
      frame.stepped = stepped
      if (stepped) tiles?.step(view.tick)
      for (let place = 0; place < list.length; place++) list[place].draw(frame)
      // A run that has not begun is built before it is drawn. The drawers have written what they draw by now,
      // and this frame leaves the picture as it was: the frame after the build draws the run, and says it is ready
      if (took && taken.run && taken.run.tick === 0) {
        build()
        return
      }
      if (presenter?.present) presenter.present()
      else renderer.render(scene, camera)
      draws = renderer.info.render.drawCalls
      if (fresh) {
        fresh = false
        events.ready(taken.look ? taken.look.id : 'plain')
      }
    },
    counts(out) {
      const memory = renderer.info.memory
      out.draws = draws
      out.squads = 0
      for (const family of ['units', 'bodies', 'shots', 'pickups'] as const) out.instances[family].fill(0)
      out.geometries = memory.geometries
      out.textures = memory.textures
      out.textureBytes = memory.texturesSize
      out.plain.length = 0
      out.motion.near = 0
      out.motion.squad = 0
      out.seam = -1
      out.loop = -1
      out.flashes = rule.most
      out.shake = 0
      out.rig.yaw = out.rig.pitch = out.rig.fastest = out.rig.ahead = 0
      out.sight = Infinity
      out.sightRow = -1
      out.lod[0] = out.lod[1] = 0
      tiles?.count(out)
      for (const drawer of list) drawer.count?.(out)
      out.plain.sort()
    },
    dispose() {
      builds += 1
      building = false
      for (let place = list.length - 1; place >= 0; place--) list[place].dispose()
      tiles?.dispose()
      tiles = null
      shape.dispose()
      look = null
    },
  }
}
