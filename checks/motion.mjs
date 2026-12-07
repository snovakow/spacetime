// The checks of the crowd's poses and squads, the banked strip, the shadows and the drawing kit's makers. Each
// prints a row of one table, which is saved beside the screenshots, under checks/shots/motion/.
//
//   node --experimental-strip-types checks/motion.mjs [base] [webgpu | webgl] [part ...]
//
// The base is the address of a server of the page, the dev server, http://localhost:5300/ unless given. The
// parts are poses, squads, figure, strip, lod, scatter, shadows, removal, back, cycle, heap and timing, all of
// them unless some are named, on both backends unless one is. The last two time the page, so they are run while
// nothing else is at work.
//
// Every part draws a page of its own, made here outside src and taken down again: Greenwood under a made-up look
// that has what the plain look lacks. Its strip is banked; its units and its sentries take poses; its soldiers are
// a figure, drawn as squads; its light names a sun, and a second variant's names none; and its scenery is a
// scatter of one shape, a scatter of several, three large pieces and a figure that plays its clip. The page has
// four levels of it. dressed is Greenwood. drilled stands five groups of guards before the first gates, so that a
// tier's squads are all drawn at one hold. stilled is drilled with the guards nearer and a mass that all but
// stands still and has no verb, so that between two held ticks nothing in the picture has changed but what moves
// by the clock: the poses, the squads and the figure. paraded stands guards all along the way out, so that squads
// are drawn through a whole run.
//
// A picture is read against a floor, two loads of one held moment, as every file here reads one. A pose, a
// squad's stride and the figure's clip are each shown twice: half-way through its cycle the picture differs, and
// a whole cycle on it is the same again.
//
//   node --experimental-strip-types checks/motion.mjs look <level> <seconds> <tier> [flag ...]
//
// saves a picture of the page at a hold, for eyes, as  look dressed 1.5 full debug
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { argv, exit } from 'node:process'
import { fileURLToPath } from 'node:url'
import { createRun, emptyProgress, startOf, tickLength } from '../src/core/index.ts'
import { game } from '../src/games/spacetime/game.ts'
import { launch, round, sleep } from './drive.mjs'

const given = argv.slice(2)
const base = given[0]?.startsWith('http') ? given.shift() : 'http://localhost:5300/'
const all = ['poses', 'squads', 'figure', 'strip', 'lod', 'scatter', 'shadows', 'removal', 'back', 'cycle', 'heap', 'timing']
const narrowed = given.filter((word) => word === 'webgpu' || word === 'webgl')
const named = given.filter((word) => !narrowed.includes(word))
const looking = named[0] === 'look'
const parts = new Set(looking ? ['look'] : named.length > 0 ? named : all)
for (const part of parts) {
  if (part === 'look' || all.includes(part)) continue
  console.error(`There is no part ${part}: the parts are ${all.join(', ')}, and look`)
  exit(2)
}
const asked = looking ? named.slice(1) : []
const shots = fileURLToPath(new URL('./shots/motion/', import.meta.url))
mkdirSync(shots, { recursive: true })

const rows = []
const values = {}
let failed = false
const row = (check, where, numbers, pass) => {
  if (pass === false) failed = true
  rows.push(`| ${check} | ${where} | ${numbers} | ${pass === null ? 'reported' : pass ? 'pass' : 'FAIL'} |`)
  console.log(rows.at(-1))
}

const backends = [
  ['webgpu', ''],
  ['webgl', '&webgl'],
].filter(([backend]) => narrowed.length === 0 || narrowed.includes(backend))

// Two pictures against a floor: the same within the floor's mean and 1 and its share and a thousandth, and
// different past its mean and 4 or its share and a hundredth. Between two backends the share is the edge-aware
const same = (floor, across, edge = false) => floor.mean <= 1 && across.mean <= floor.mean + 1 && (edge ? across.edge <= floor.edge + 0.001 : across.share <= floor.share + 0.001)
const differs = (floor, across) => floor.mean <= 1 && (across.mean > floor.mean + 4 || across.share > floor.share + 0.01)
const told = (found, edge = false) => `mean ${round(found.mean)}, share ${round(found.share, 5)}${edge ? `, edge-aware ${round(found.edge, 5)}` : ''}`
const larger = (one, two) => ({ mean: Math.max(one.mean, two.mean), share: Math.max(one.share, two.share), edge: Math.max(one.edge, two.edge) })

// ───── The levels of the made-up page, here and in the page ─────

const greenwood = game.journeys.flatMap((journey) => journey.levels).find((one) => one.id === 'greenwood')
// Five groups of guards side by side, each a step further on than the last
const rank = (s, each) => [-3, -1.5, 0, 1.5, 3].map((x, place) => ({ cast: 'guard', s: s + place * 1.5, x, width: 1, count: each }))
const guarded = (strength, guards, more = {}) => ({ ...greenwood.play, ...more, cast: { ...greenwood.play.cast, guard: { kind: 'hold', strength } }, bodies: [...greenwood.play.bodies, ...guards] })
const plays = {
  dressed: greenwood.play,
  // Each guard too strong to fall before the hold
  drilled: guarded(60, rank(22, 5)),
  stilled: guarded(60, rank(8, 5), { speed: 0.001, verb: undefined }),
  // Each weak enough for the mass's fire to clear, so that a squad's rows go one by one all the way out
  paraded: guarded(2, Array.from({ length: 28 }, (_, place) => ({ cast: 'guard', s: 60 + place * 12, x: place % 2 ? 3 : -3, width: 1, count: 4 }))),
}
// The first of the guards' groups among a level's bodies: a body's group is its entry's place there
const firstGuards = greenwood.play.bodies.length

// The rules here, as the page plays them: one of the levels on seed 1 with the pilot, to its result or to a tick
function played(play, { mass, until } = {}, each) {
  const run = createRun({ ...greenwood, play }, { ...startOf(game, greenwood, emptyProgress), seed: 1, pilot: true, ...(mass ? { mass } : {}) })
  const last = until ?? Infinity
  while (!run.result && run.tick < last) {
    run.advance(tickLength, { steer: 0, pace: 0 })
    each?.(run)
  }
  return run
}

// The figure's march, as the made-up look gives it: a clip of 0.7 seconds in which the left leg swings from 0.8
// of a radian forward to as far back at the clip's middle, and forward again. And the turn that spreads phases
// taken one after another, by which a squad's phase follows its group
const clipSeconds = 0.7
const golden = 0.6180339887498949
const part = (value) => value - Math.floor(value)
const legAt = (clip) => (clip < 0.5 ? 0.8 - 3.2 * clip : -0.8 + 3.2 * (clip - 0.5))
const legOf = (time, phase) => legAt(part(time / clipSeconds + phase))
// The furthest a leg turns in one tick, and the furthest a pose's weight moves in one: two moments a cycle of
// 0.8 seconds, eased, so at its steepest one and a half times as fast as evenly
const legTick = 3.2 / (clipSeconds * 60)
const weightTick = (2 / (0.8 * 60)) * 1.5

// ───── The page of the made-up look ─────

const pageFiles = {
  'index.html': '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width" />\n    <link rel="icon" href="data:," />\n    <title>A made-up look</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="./page.ts"></script>\n  </body>\n</html>\n',
  'page.ts': `import { mount } from '/src/core/page.ts'
import { game } from '/src/games/spacetime/game.ts'
const journey = game.journeys.find((one) => one.levels.some((level) => level.id === 'greenwood'))
const level = journey?.levels.find((one) => one.id === 'greenwood')
const root = document.getElementById('root')
if (!root || !journey || !level) throw new Error('The page has nothing to put the game in, or no level to play')
const plays = ${JSON.stringify(plays)}
mount({
  root,
  game: { id: 'made-up', title: 'Made up', journeys: [{ ...journey, levels: Object.entries(plays).map(([id, play]) => ({ ...level, id, look: 'madeUp', play })) }] },
  looks: { madeUp: () => import('./look.ts') },
  site: 'made-up',
})
`,
  'look.ts': `import { BoxGeometry, CapsuleGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardNodeMaterial } from 'three/webgpu'
import type { BufferGeometry } from 'three/webgpu'
import { defineLook, figure, hash, large, motion, scatter, shapes } from '/src/core/kit.ts'
import type { CrowdSkin, Figure, Part } from '/src/core/kit.ts'

const asked = new URLSearchParams(location.search)

// A capsule that leans one way and squats, then the other way and stretches: the mass's units, and the sentries
const capsule = (): BufferGeometry => new CapsuleGeometry(0.16, 0.3, 4, 10).translate(0, 0.31, 0)
const poses = (): BufferGeometry[] => {
  const rest = capsule()
  const made = [
    shapes.moved(rest, (at) => {
      at.x += at.y * 0.6
      at.y *= 0.75
    }),
    shapes.moved(rest, (at) => {
      at.x -= at.y * 0.6
      at.y *= 1.3
    }),
  ]
  rest.dispose()
  return made
}
const units: CrowdSkin = {
  near: (context) => ({ geometry: capsule(), material: new MeshStandardNodeMaterial({ color: context.palette.unit, roughness: 0.6 }) }),
  motion: motion.ranked(0.45),
  poses,
}
const sentry: CrowdSkin = {
  near: () => ({ geometry: capsule(), material: new MeshStandardNodeMaterial({ color: '#d98a2b', roughness: 0.6 }) }),
  poses,
}

// A figure of eleven bones that marches: its legs and arms swing against one another, and it rises at each step
const walker: Figure = {
  bones: [
    { name: 'hips', at: [0, 0.34, 0] },
    { name: 'chest', parent: 'hips', at: [0, 0.2, 0] },
    { name: 'head', parent: 'chest', at: [0, 0.16, 0] },
    { name: 'armL', parent: 'chest', at: [-0.17, 0.08, 0] },
    { name: 'handL', parent: 'armL', at: [0, -0.28, 0] },
    { name: 'armR', parent: 'chest', at: [0.17, 0.08, 0] },
    { name: 'handR', parent: 'armR', at: [0, -0.28, 0] },
    { name: 'legL', parent: 'hips', at: [-0.07, 0, 0] },
    { name: 'footL', parent: 'legL', at: [0, -0.33, 0] },
    { name: 'legR', parent: 'hips', at: [0.07, 0, 0] },
    { name: 'footR', parent: 'legR', at: [0, -0.33, 0] },
  ],
  clips: {
    march: {
      seconds: 0.7,
      tracks: {
        legL: [{ at: 0, turn: [0.8, 0, 0] }, { at: 0.5, turn: [-0.8, 0, 0] }],
        legR: [{ at: 0, turn: [-0.8, 0, 0] }, { at: 0.5, turn: [0.8, 0, 0] }],
        armL: [{ at: 0, turn: [-1, 0, 0] }, { at: 0.5, turn: [1, 0, 0] }],
        armR: [{ at: 0, turn: [1, 0, 0] }, { at: 0.5, turn: [-1, 0, 0] }],
        hips: [{ at: 0, move: [0, 0, 0] }, { at: 0.25, move: [0, 0.06, 0] }, { at: 0.5, move: [0, 0, 0] }, { at: 0.75, move: [0, 0.06, 0] }],
      },
    },
  },
}
// Its shape, of six boxes, each cut along its length so that it bends
const body = (): BufferGeometry =>
  figure.weigh(
    shapes.join([
      new BoxGeometry(0.26, 0.3, 0.14, 1, 2, 1).translate(0, 0.49, 0),
      new BoxGeometry(0.16, 0.16, 0.16).translate(0, 0.74, 0),
      new BoxGeometry(0.07, 0.3, 0.08, 1, 3, 1).translate(-0.17, 0.47, 0),
      new BoxGeometry(0.07, 0.3, 0.08, 1, 3, 1).translate(0.17, 0.47, 0),
      new BoxGeometry(0.09, 0.34, 0.1, 1, 3, 1).translate(-0.07, 0.17, 0),
      new BoxGeometry(0.09, 0.34, 0.1, 1, 3, 1).translate(0.07, 0.17, 0),
    ]),
    walker,
    8,
  )
const marcher = (colour: string): CrowdSkin => ({
  near: () => ({ geometry: body(), material: new MeshStandardNodeMaterial({ color: colour, roughness: 0.7 }) }),
  figure: walker,
})

// The sky's light and a sun, which the first variant names and the second does not
const lit = (names: boolean): Part => () => {
  const group = new Group()
  const sky = new HemisphereLight('#dfe6ff', '#2a2f3d', 1.4)
  const sun = new DirectionalLight('#fff3dd', 2.4)
  sun.position.set(-9, 16, 7)
  group.add(sky, sun, sun.target)
  return { object: group, ...(names ? { sun } : {}), dispose: () => (sky.dispose(), sun.dispose()) }
}

// Beside the strip: a wood of two trees and a rock, as one scatter of several shapes; stones along the verges,
// as a scatter of one; three crags, each a large piece with a full form and a simpler one; and a giant of the
// soldiers' figure by the start, playing its clip
const scenery: Part = (context) => {
  const group = new Group()
  const strip = context.level?.play.strip
  const length = strip?.length ?? 100
  const half = (strip?.width ?? 8) / 2
  const ground = (): MeshStandardNodeMaterial => new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, flatShading: true })
  const wood = scatter.lay(context, {
    shapes: [shapes.conifer(), shapes.conifer({ height: 7, width: 2.8, tiers: 4, boughs: '#3d7a35' }), shapes.rock({ size: 1.6, seed: 3 })],
    material: ground(),
    count: 240,
    place(index, out) {
      const drawn = hash.hash(index, hash.keys[2])
      out.s = 30 + hash.hash(index) * length
      out.x = (index % 2 ? 1 : -1) * (half + 12 + hash.part(drawn, 0) * 16)
      out.turn = hash.part(drawn, 1) * 6.283
      out.scale = 0.7 + hash.part(drawn, 2) * 0.7
      out.shape = Math.floor(hash.part(drawn, 3) * 3)
    },
  })
  const stones = scatter.lay(context, {
    shapes: [shapes.rock({ size: 0.55, detail: 0, seed: 9, colour: '#9a968c' })],
    material: ground(),
    count: 160,
    place(index, out) {
      out.s = hash.hash(index, hash.keys[3]) * length
      out.x = (index % 2 ? 1 : -1) * (half + 0.9 + hash.hash(index, hash.keys[4]) * 0.8)
      out.turn = index
      out.scale = 0.6 + hash.hash(index, hash.keys[5]) * 0.8
    },
  })
  // A crag's full form is a tall spire and its simpler one a low block, so that the two tell apart at a glance,
  // and so do the shadows they cast onto the strip
  const crags = [38, 150, 300].map((s, place) =>
    large.piece(context, {
      levels: [
        { object: new Mesh(shapes.rock({ size: 7, squat: 2.2, detail: 3, seed: place, colour: '#8c7f73' }), ground()), from: 0 },
        { object: new Mesh(shapes.rock({ size: 7, squat: 0.8, detail: 0, seed: place, colour: '#8c7f73' }), ground()), from: 70 },
      ],
      s,
      x: place % 2 ? half + 6 : -half - 6,
      turn: place,
    }),
  )
  // With picking=three in the address the crags are left to three's own picking of a form, to show what it does
  if (asked.get('picking') === 'three') for (const crag of crags) Object.assign(crag.object, { autoUpdate: true })
  const giant = figure.stand(body(), new MeshStandardNodeMaterial({ color: '#c9a24a', roughness: 0.7 }), walker)
  giant.mesh.scale.setScalar(7)
  context.shape.place(14, -half - 5, 0, giant.mesh.position)
  const drawings = [wood, stones, ...crags]
  group.add(...drawings.map((one) => one.object), giant.mesh)
  // What a check reads from the page
  Object.assign(globalThis, { madeUp: group, madeUpShape: context.shape, madeUpPlay: context.play })
  // With watch=a,b in the address the longest wait between two frames from tick a to tick b is kept beside them
  const watch = asked.get('watch')?.split(',').map(Number)
  let last = 0
  let gap = 0
  return {
    object: group,
    update() {
      giant.pose(context.play.time)
      if (!watch) return
      const now = performance.now()
      if (context.play.tick >= watch[0] && context.play.tick < watch[1] && now - last > gap) {
        gap = now - last
        Object.assign(globalThis, { madeUpGap: gap })
      }
      last = now
    },
    dispose() {
      // With leak=stones in the address the stones are left as they are, to show that a check sees it
      for (const one of drawings) if (one !== stones || asked.get('leak') !== 'stones') one.dispose()
      giant.dispose()
      giant.mesh.geometry.dispose()
      giant.mesh.material.dispose()
    },
  }
}

export default defineLook({
  id: 'made-up',
  palette: { strip: '#6f8f5a', unit: '#3fa7ff' },
  strip: { kind: 'banked', bends: [{ at: -25, length: 110, turn: 0.75 }, { at: 95, length: 130, turn: -1.2, rise: 7 }, { at: 240, length: 150, turn: 1, rise: -5 }, { at: 400, length: 120, turn: -0.6 }], lean: 9 },
  skins: { units, bodies: { sentry, soldier: marcher('#b0483c'), guard: marcher('#8a4fb5') } },
  // With light=none in the address the look gives no light of its own, and takes the plain one
  ...(asked.get('light') === 'none' ? {} : { light: lit(true) }),
  scenery,
  variants: [{ id: 'named' }, { id: 'unnamed', light: lit(false) }],
})
`,
}
const pageFolder = `${shots}page/`
const madeUp = `${base}checks/shots/motion/page/index.html`
rmSync(pageFolder, { recursive: true, force: true })
mkdirSync(pageFolder, { recursive: true })
for (const [name, text] of Object.entries(pageFiles)) writeFileSync(`${pageFolder}${name}`, text)

const stage = 'document.querySelector("#stage")'
const held = `${stage}?.dataset.held === "true"`
const finished = `${stage}?.dataset.result`
const begun = 'document.querySelector(".count") && !document.querySelector(".count").hidden'
// What is read from the page at a hold, beside its read-out. From the made-up look's scenery: each scatter by the
// kind of mesh it is and how many it draws, each large piece by the form it stands at, and how far the giant's
// left leg is turned. From the whole scene: the lights that cast a shadow, by where they stand; how many discs are
// drawn; each near mesh that is posed, the mass's first, with each instance's phase and the weights of its poses;
// each squad drawn, with how far its skeleton's left leg is turned and the phase of each of its rows; and the
// strip's frame at a place along it
const seen = (s) => `(() => {
  const out = { laid: [], squads: [], posed: [], units: null, discs: null, giant: null, casts: [], time: globalThis.madeUpPlay?.time ?? null, gap: globalThis.madeUpGap ?? null, frame: null }
  const leg = (mesh) => {
    const bone = mesh.skeleton.getBoneByName('legL')
    return bone ? 2 * Math.atan2(bone.quaternion.x, bone.quaternion.w) : null
  }
  globalThis.madeUp?.traverse((o) => {
    if (o.isBatchedMesh) out.laid.push(['BatchedMesh', o.instanceCount])
    else if (o.isInstancedMesh) out.laid.push(['InstancedMesh', o.count])
    else if (o.isLOD) out.laid.push(['LOD', o.getCurrentLevel()])
    else if (o.isSkinnedMesh) out.giant = leg(o)
  })
  let top = globalThis.madeUp
  while (top?.parent) top = top.parent
  top?.traverse((o) => {
    if (o.isLight && o.castShadow) out.casts.push(o.position.toArray())
    const kept = o.geometry?.attributes
    if (!kept) return
    if (kept.discPlace) out.discs = o.count
    if (!kept.crowdOwn) return
    const rows = kept.crowdOwn.data.array
    if (o.isInstancedMesh && o.morphTexture) {
      const image = o.morphTexture.image
      const each = []
      for (let i = 0; i < o.count; i++) each.push([rows[i * 12 + 4], ...image.data.subarray(i * image.width + 1, (i + 1) * image.width)])
      out.posed.push({ count: o.count, targets: Object.keys(o.geometry.morphAttributes ?? {}).length, each })
    }
    if (o.isSkinnedMesh && o.count > 0) out.squads.push({ count: o.count, leg: leg(o), phases: Array.from({ length: o.count }, (_, place) => rows[place * 12 + 4]) })
  })
  out.units = out.posed[0] ?? null
  if (globalThis.madeUpShape) {
    const v = () => ({ x: 0, y: 0, z: 0 })
    const frame = globalThis.madeUpShape.frame(${s}, 0, { origin: v(), across: v(), up: v(), along: v() })
    out.frame = { across: frame.across, up: frame.up }
  }
  return out
})()`
const loud = (line) => /^(exception|log error|error|warning)/.test(line) && !line.includes('THREE.Clock') && !/favicon/.test(line)

// A held tick as the address names it: a hundredth of a tick past it, so that the clock stops inside that tick
// whatever a sum of fractions makes of the seconds
const hold = (tick) => ((tick + 0.01) / 60).toFixed(5)

// The boxes of the picture, 1,280 by 720, that hold a thing of the stilled level's: the mass of sixty, the one
// unit, the guards and the giant
const boxes = { mass: [430, 490, 850, 670], unit: [540, 470, 740, 680], guards: [470, 255, 810, 395], giant: [280, 60, 460, 290] }

const chrome = await launch({ port: 9361, width: 1280, height: 720 })
const troubles = []
const misread = []
const torn = []
try {
  // Three pages at a time
  let free = 3
  const waiting = []
  const enter = async () => {
    if (free > 0) free -= 1
    else await new Promise((go) => waiting.push(go))
  }
  const leave = () => {
    const next = waiting.shift()
    if (next) next()
    else free += 1
  }

  // One load of the made-up page at a hold: its picture, its read-out, what the page says of itself and what it
  // said aloud
  const visit = async (query, name, s = 0, expected = null) => {
    await enter()
    const page = await chrome.page()
    try {
      await page.goto(`${madeUp}?${query}`, held, 150000)
      // A frame more, so that the picture is the one the attributes were read from. A held page draws one
      // picture, and a shot of a browser busy with three pages now and then comes back torn, its lowest rows
      // filled from its top: so a shot is kept once the shot after it is the same
      await sleep(150)
      let picture = await page.shot()
      for (let tries = 0; tries < 6; tries++) {
        await sleep(120)
        const next = await page.shot()
        const across = await chrome.compare(picture, next)
        picture = next
        if (across.mean === 0 && across.share === 0) break
        torn.push(name)
      }
      if (name) writeFileSync(`${shots}${name}.png`, Buffer.from(picture, 'base64'))
      const read = await page.attributes()
      const found = await page.evaluate(seen(s))
      const trouble = [...page.log.filter(loud), ...page.failed].filter((line) => !expected?.test(line))
      for (const line of trouble) troubles.push(`${name}: ${line.replace(/\s+/g, ' ').slice(0, 200)}`)
      return { picture, read, seen: found, trouble }
    } finally {
      await page.close()
      leave()
    }
  }

  // A load by what it holds, taken once however many parts read it: a level at a tick, at a tier, with whatever
  // else of the address. Each is checked for the backend, the tier and the tick it asked for
  const loads = new Map()
  const take = (backend, level, tick, { tier = 'full', more = '', again = false, s = 0 } = {}) => {
    const query = `level=${level}&pilot&seed=1&at=${hold(tick)}&tier=${tier}${more}${backend === 'webgl' ? '&webgl' : ''}`
    const name = `${level}-${tick}-${tier}${more.replace(/[^a-z0-9]+/gi, '-')}${again ? '-again' : ''}-${backend}`
    const key = `${query}#${again}#${s}`
    if (!loads.has(key))
      loads.set(
        key,
        visit(query, name, s).then((one) => {
          if (one.read.backend !== backend || one.read.tier !== tier || one.read.tick !== tick) misread.push(`${name}: data-backend ${one.read.backend}, data-tier ${one.read.tier}, tick ${one.read.tick}`)
          values[name] = { read: one.read, seen: { ...one.seen, posed: one.seen.posed.map((mesh) => mesh.count), units: one.seen.units ? { count: one.seen.units.count, targets: one.seen.units.targets } : null }, trouble: one.trouble }
          return { ...one, name }
        }),
      )
    return loads.get(key)
  }
  const sixty = { more: '&mass=60' }
  // A row for two pictures, read against a floor
  const pair = async (check, where, a, b, box, floor, want) => {
    const across = await chrome.compare(a.picture, b.picture, box)
    row(check, where, `${told(across)}, over a floor of ${told(floor)}${box ? `, in the box ${box.join(', ')}` : ''}; ${a.name} and ${b.name}`, want === 'same' ? same(floor, across) : differs(floor, across))
    return across
  }

  if (parts.has('look')) {
    const [level = 'dressed', at = '1.5', tier = 'full', ...rest] = asked
    for (const [backend, flag] of backends) {
      const query = `level=${level}&pilot&seed=1&at=${at}&tier=${tier}${rest.map((word) => `&${word}`).join('')}${flag}`
      const name = `look-${level}-${at}-${tier}${rest.length ? `-${rest.join('-').replace(/[^a-z0-9-]/gi, '_')}` : ''}-${backend}`
      const one = await visit(query, name)
      const { backend: read, tier: readTier, tick, count, draws, instances, motion, lod, frameMs } = one.read
      row(`a look at ${level}, ${at} s`, backend, `data-backend ${read}, data-tier ${readTier}, tick ${tick}, count ${count}, draws ${JSON.stringify(draws)}, instances ${JSON.stringify(instances)}, motion ${JSON.stringify(motion)}, lod ${JSON.stringify(lod)}, frame ${JSON.stringify(frameMs)}; laid ${JSON.stringify(one.seen.laid)}, squads ${JSON.stringify(one.seen.squads)}, discs ${one.seen.discs}, casts ${JSON.stringify(one.seen.casts)}; ${one.trouble.length} lines of trouble`, null)
    }
  }

  for (const [backend] of backends) {
    if (parts.has('poses')) {
      // The mass of sixty, standing: half a cycle of the poses on, 24 ticks, its picture differs, and a whole
      // cycle on it is the same again, since nothing else in the picture moves. The ticks are ones at which a unit
      // of the first phase stands near a pose and not half-way between two
      const [a, again, half, whole] = await Promise.all([take(backend, 'stilled', 291, sixty), take(backend, 'stilled', 291, { ...sixty, again: true }), take(backend, 'stilled', 315, sixty), take(backend, 'stilled', 339, sixty)])
      const floor = await chrome.compare(a.picture, again.picture)
      const floorMass = await chrome.compare(a.picture, again.picture, boxes.mass)
      row('floor: two loads of one held moment, a mass of sixty standing', backend, `the whole picture ${told(floor, true)}; the mass's box ${told(floorMass)}`, floor.mean <= 1)
      await pair('the near band at two held ticks half a cycle of its poses apart', backend, a, half, boxes.mass, floorMass, 'differ')
      await pair('the near band a whole cycle on', backend, a, whole, boxes.mass, floorMass, 'same')
      const posed = a.seen.units.each.filter(([, ...weights]) => weights.reduce((sum, weight) => sum + weight, 0) > 0.5).length
      const apart = new Set(a.seen.units.each.map(([, ...weights]) => weights.map((weight) => round(weight, 2)).join(' '))).size
      row('data-motion: the near band out of step', backend, `data-motion ${JSON.stringify(a.read.motion)}, the spread of the phases of the ${a.read.instances.units[0]} units drawn near; in the page ${posed} of ${a.seen.units.count} instances hold a pose, in ${apart} different blends`, a.read.motion[0] > 0.5 && posed === a.seen.units.count && apart > a.seen.units.count / 2)

      // The level's first unit, alone: the mass takes a pose from a count of one
      const [one, oneAgain, oneHalf, oneWhole] = await Promise.all([take(backend, 'stilled', 291), take(backend, 'stilled', 291, { again: true }), take(backend, 'stilled', 315), take(backend, 'stilled', 339)])
      const floorUnit = await chrome.compare(one.picture, oneAgain.picture, boxes.unit)
      await pair('a mass of one at two held ticks half a cycle apart', backend, one, oneHalf, boxes.unit, floorUnit, 'differ')
      await pair('a mass of one a whole cycle on', backend, one, oneWhole, boxes.unit, floorUnit, 'same')
      const weights = (load) => load.seen.units.each[0].slice(1).map((weight) => round(weight, 3))
      row('the mesh of a mass of one', backend, `count ${one.read.count}; the near mesh draws ${one.seen.units.count} instance and its shape holds ${one.seen.units.targets} morph targets of three's own; the weights of its two poses ${JSON.stringify(weights(one))} at tick 291 and ${JSON.stringify(weights(oneHalf))} at tick 315, which half a cycle swaps`, one.read.count === 1 && one.seen.units.count === 1 && one.seen.units.targets === 0 && Math.abs(weights(one)[0] - weights(oneHalf)[1]) < 0.02 && Math.abs(weights(one)[1] - weights(oneHalf)[0]) < 0.02 && Math.abs(weights(one)[0] - weights(oneHalf)[0]) > 0.2)
    }

    if (parts.has('squads')) {
      const wanted = { full: 4, mid: 2, phone: 0 }
      const byTier = await Promise.all(Object.keys(wanted).map((tier) => take(backend, 'drilled', 90, { tier })))
      for (const [place, tier] of Object.keys(wanted).entries()) {
        const one = byTier[place]
        row(`data-draws at the ${tier} tier, five groups of a figure's bodies standing near`, backend, `data-draws ${JSON.stringify(one.read.draws)}: ${one.read.draws[1]} squads; in the page ${one.seen.squads.length} skinned meshes draw, ${JSON.stringify(one.seen.squads.map((squad) => squad.count))} bodies each; data-instances bodies ${JSON.stringify(one.read.instances.bodies)}`, one.read.draws[1] === wanted[tier] && one.seen.squads.length === wanted[tier])
      }
      // The squads' stride: half the figure's clip on, 21 ticks, the guards' picture differs, and a whole clip on
      // it is the same again
      const [a, again, half, whole] = await Promise.all([take(backend, 'stilled', 300, sixty), take(backend, 'stilled', 300, { ...sixty, again: true }), take(backend, 'stilled', 321, sixty), take(backend, 'stilled', 342, sixty)])
      const floor = await chrome.compare(a.picture, again.picture, boxes.guards)
      await pair("the squads at two held ticks half their figure's clip apart", backend, a, half, boxes.guards, floor, 'differ')
      await pair('the squads a whole clip on', backend, a, whole, boxes.guards, floor, 'same')
      row('data-motion: a squad in step', backend, `data-motion ${JSON.stringify(a.read.motion)}, with ${a.read.draws[1]} squads drawn: a squad has one skeleton, so the spread of the phases within it is none`, a.read.motion[1] === 0 && a.read.draws[1] === 4)
      // Each squad's phase is its group's: the leg of each squad's skeleton against what its group's phase gives
      const legs = a.seen.squads.map((squad) => squad.leg)
      const groups = [0, 1, 2, 3].map((place) => firstGuards + place)
      const byGroup = groups.map((group) => legOf(a.seen.time, part(group * golden)))
      const off = Math.max(...legs.map((leg, place) => Math.abs(leg - byGroup[place])))
      const closest = Math.min(...legs.flatMap((leg, place) => legs.slice(place + 1).map((other) => Math.abs(leg - other))))
      values[`squads-phases-${backend}`] = { time: a.seen.time, legs, byGroup }
      row("the phases of the squads: each its group's own, and no two alike", backend, `the left leg of each squad's skeleton ${JSON.stringify(legs.map((leg) => round(leg, 4)))} radians; by the groups ${groups.join(', ')} of the level's bodies ${JSON.stringify(byGroup.map((leg) => round(leg, 4)))}; furthest off ${round(off, 5)}; the two closest stand ${round(closest, 4)} apart`, legs.length === 4 && off < 0.002 && closest > 0.01)
    }

    if (parts.has('figure')) {
      // The giant plays its clip: half the clip on its picture differs, and a whole clip on it is the same
      const [a, again, half, whole] = await Promise.all([take(backend, 'stilled', 300, sixty), take(backend, 'stilled', 300, { ...sixty, again: true }), take(backend, 'stilled', 321, sixty), take(backend, 'stilled', 342, sixty)])
      const floor = await chrome.compare(a.picture, again.picture, boxes.giant)
      await pair('a figure at two held ticks half its clip apart', backend, a, half, boxes.giant, floor, 'differ')
      await pair('a figure a whole clip on', backend, a, whole, boxes.giant, floor, 'same')
      const off = Math.max(...[a, half, whole].map((one) => Math.abs(one.seen.giant - legOf(one.seen.time, 0))))
      row("the figure's left leg, by its clip", backend, `${[a, half, whole].map((one) => `${round(one.seen.giant, 4)} radians at tick ${one.read.tick}`).join(', ')}; furthest from the clip's own ${round(off, 5)}`, off < 0.002)
    }

    if (parts.has('strip')) {
      // With the marks of the proofs, where the count is one and the strip under the unit is banked: the dot is
      // laid by the vertex stage, from the crowd's own buffer, and the cross by the rig, on the CPU
      for (const tick of [30, 90]) {
        const one = await take(backend, 'dressed', tick, { more: '&debug', s: tick / 6 })
        const dot = await chrome.find(one.picture, [255, 255, 0], 40)
        const cross = await chrome.find(one.picture, [255, 0, 255], 40)
        const apart = dot.count && cross.count ? Math.hypot(dot.centroid[0] - cross.centroid[0], dot.centroid[1] - cross.centroid[1]) : null
        const lean = one.seen.frame ? Math.asin(Math.max(-1, Math.min(1, one.seen.frame.across.y))) : 0
        values[`strip-${tick}-${backend}`] = { dot, cross, frame: one.seen.frame }
        row(`the unit's dot and the cross at tick ${tick}, the strip banked`, backend, `count ${one.read.count}, data-x ${one.read.x}; the dot's centre ${dot.count ? dot.centroid.map((value) => round(value, 2)).join(', ') : 'not found'} and the cross's ${cross.count ? cross.centroid.map((value) => round(value, 2)).join(', ') : 'not found'}, ${apart === null ? 'no distance' : `${round(apart, 2)} pixels apart`}; across the strip there its surface leans ${round((lean * 180) / Math.PI, 2)} degrees; ${one.name}`, apart !== null && apart <= 1 && one.read.count === 1 && Math.abs(lean) > 0.02)
      }
    }

    if (parts.has('lod')) {
      const forms = (one) => one.seen.laid.filter(([kind]) => kind === 'LOD').map(([, level]) => level)
      const [near, off, phone] = await Promise.all([take(backend, 'dressed', 90), take(backend, 'dressed', 90, { more: '&variant=unnamed' }), take(backend, 'dressed', 90, { tier: 'phone' })])
      row('data-lod at one held moment', backend, `data-lod ${JSON.stringify(near.read.lod)}: full, simpler; the three pieces stand at the forms ${JSON.stringify(forms(near))}`, near.read.lod[0] >= 1 && near.read.lod[1] >= 1 && near.read.lod[0] + near.read.lod[1] === 3)
      row('data-lod with the map off, by the variant whose light names no sun', backend, `data-lod ${JSON.stringify(off.read.lod)}, forms ${JSON.stringify(forms(off))}; data-variant ${off.read.variant}, lights that cast ${off.seen.casts.length}`, off.read.variant === 'unnamed' && off.seen.casts.length === 0 && JSON.stringify(off.read.lod) === JSON.stringify(near.read.lod) && JSON.stringify(forms(off)) === JSON.stringify(forms(near)))
      row('data-lod at the phone tier, which draws discs', backend, `data-lod ${JSON.stringify(phone.read.lod)}, forms ${JSON.stringify(forms(phone))}; discs ${phone.seen.discs}`, JSON.stringify(phone.read.lod) === JSON.stringify(near.read.lod) && phone.seen.discs !== null)
      // Left to three, a piece takes the form the last view drawn picks, which is the sun's: at a tick where the
      // rig stands far from every piece, and at one where it stands by the third
      for (const tick of [1392, 1740]) {
        const [ours, threes] = await Promise.all([take(backend, 'dressed', tick), take(backend, 'dressed', tick, { more: '&picking=three' })])
        const across = await chrome.compare(ours.picture, threes.picture)
        row(`the forms at tick ${tick}, picked here and left to three's own picking`, backend, `picked here: forms ${JSON.stringify(forms(ours))}, data-lod ${JSON.stringify(ours.read.lod)}; left to three: forms ${JSON.stringify(forms(threes))} after a frame, data-lod ${JSON.stringify(threes.read.lod)}; the two pictures ${told(across)}; ${ours.name} and ${threes.name}`, JSON.stringify(forms(ours)) !== JSON.stringify(forms(threes)))
      }
    }

    if (parts.has('scatter')) {
      const one = await take(backend, 'dressed', 90)
      const kinds = one.seen.laid.filter(([kind]) => kind !== 'LOD')
      row('scattered scenery: one shape and several', backend, `in the page ${JSON.stringify(kinds)}: the stones, of one shape, and the wood, of three; data-draws ${JSON.stringify(one.read.draws)}`, JSON.stringify(kinds) === JSON.stringify([['BatchedMesh', 240], ['InstancedMesh', 160]]))
    }

    if (parts.has('shadows')) {
      // The fitted map on and off: the look's first variant, whose light names its sun, against its second, whose
      // same lights name none. Read by row over the rows the crowd stands in, each against its own floor
      const [on, again, off] = await Promise.all([take(backend, 'stilled', 300, sixty), take(backend, 'stilled', 300, { ...sixty, again: true }), take(backend, 'stilled', 300, { more: '&mass=60&variant=unnamed' })])
      const [top, bottom] = [boxes.mass[1], boxes.mass[3]]
      let differ = 0
      let alike = 0
      for (let y = top; y < bottom; y++) {
        const box = [0, y, 1280, y + 1]
        const floor = await chrome.compare(on.picture, again.picture, box)
        const across = await chrome.compare(on.picture, off.picture, box)
        if (across.mean > floor.mean + 4 || across.share > floor.share + 0.02) differ += 1
        else if (across.mean <= floor.mean + 1 && across.share <= floor.share + 0.001) alike += 1
      }
      const band = await chrome.compare(on.picture, off.picture, [0, top, 1280, bottom])
      row('shadows at the full tier: the rows under the crowd, the fitted map on and off', backend, `of the rows ${top} to ${bottom - 1}, ${differ} differ and ${alike} are the same; over them all ${told(band)}; lights that cast ${on.seen.casts.length} and ${off.seen.casts.length}, data-draws ${JSON.stringify(on.read.draws)} and ${JSON.stringify(off.read.draws)}; ${on.name} and ${off.name}`, differ >= 20 && on.seen.casts.length === 1 && off.seen.casts.length === 0 && off.read.variant === 'unnamed')

      const [discs, discsAgain, none] = await Promise.all([take(backend, 'stilled', 300, { ...sixty, tier: 'phone' }), take(backend, 'stilled', 300, { ...sixty, tier: 'phone', again: true }), take(backend, 'stilled', 300, { tier: 'phone', more: '&mass=60&variant=unnamed' })])
      const floor = await chrome.compare(discs.picture, discsAgain.picture, boxes.mass)
      const across = await chrome.compare(discs.picture, none.picture, boxes.mass)
      row('shadows at the phone tier: discs', backend, `${discs.seen.discs} discs drawn in one draw, under ${discs.read.instances.units.reduce((sum, value) => sum + value, 0)} units and the bodies that stand near; no light casts (${discs.seen.casts.length}); the mass's box with the discs and without ${told(across)}, over a floor of ${told(floor)}; data-draws ${JSON.stringify(discs.read.draws)} and ${JSON.stringify(none.read.draws)}; ${discs.name} and ${none.name}`, discs.seen.discs >= 60 && none.seen.discs === null && discs.seen.casts.length === 0 && differs(floor, across))

      // A look with no light of its own takes the plain light, and its shadows fall from the plain light's sun
      const [bare, without] = await Promise.all([take(backend, 'stilled', 300, { more: '&mass=60&light=none' }), take(backend, 'stilled', 300, { more: '&mass=60&without=light' })])
      const sunOf = (one) => JSON.stringify(one.seen.casts.map((at) => at.map((value) => round(value, 2))))
      const alikeToo = await chrome.compare(bare.picture, without.picture)
      const floorWhole = await chrome.compare(on.picture, again.picture)
      row("a look with no light of its own: shadows from the plain light's sun", backend, `the light that casts stands at ${sunOf(bare)} where the look gives no light, at ${sunOf(without)} with its own left out by the address, and at ${sunOf(on)} under its own; data-draws ${JSON.stringify(bare.read.draws)}, ${JSON.stringify(without.read.draws)}, ${JSON.stringify(on.read.draws)}; the first two pictures ${told(alikeToo)}, over a floor of ${told(floorWhole)}; ${bare.name}`, sunOf(bare) === '[[6,20,10]]' && sunOf(without) === '[[6,20,10]]' && sunOf(on) === '[[-9,16,7]]' && same(floorWhole, alikeToo))
    }

    if (parts.has('removal')) {
      // A near-band pose across a removal: the forty sentries, which take poses and are shot one by one. At the
      // tick of a loss and the tick before it, each sentry's weights are read by the sentry, which its phase
      // tells, and by its place in the mesh. A sentry's pose moves by a tick's worth and no more; read by place,
      // the same numbers jump where a row was moved into the place of the one lost, which is what a pose taken
      // from a row's place would have drawn
      const shifted = (before, after) => {
        const was = new Map(before.each.map(([phase, ...weights]) => [round(phase, 6), weights]))
        let byUnit = 0
        let kept = 0
        for (const [phase, ...weights] of after.each) {
          const then = was.get(round(phase, 6))
          if (!then) continue
          kept += 1
          for (const [place, weight] of weights.entries()) byUnit = Math.max(byUnit, Math.abs(weight - then[place]))
        }
        let byPlace = 0
        for (const [place, [, ...weights]] of after.each.entries()) for (const [pose, weight] of weights.entries()) byPlace = Math.max(byPlace, Math.abs(weight - (before.each[place]?.[pose + 1] ?? weight)))
        return { before: before.count, after: after.count, kept, byUnit, byPlace }
      }
      const fallenOf = (group, least, until) => {
        const ticks = []
        let last = plays.dressed.bodies[group].count
        played(plays.dressed, { until }, (run) => {
          const bodies = run.world.bodies
          let now = 0
          for (let at = 0; at < bodies.count; at++) if (bodies.group[at] === group) now += 1
          if (now < last && now >= least) ticks.push(run.tick)
          last = now
        })
        return ticks
      }
      const sentries = fallenOf(3, 8, 2200).slice(0, 4)
      let shown = false
      for (const tick of sentries) {
        const [before, after] = await Promise.all([take(backend, 'dressed', tick - 1), take(backend, 'dressed', tick)])
        if (!before.seen.posed[1] || !after.seen.posed[1]) continue
        const found = shifted(before.seen.posed[1], after.seen.posed[1])
        values[`removal-near-${tick}-${backend}`] = found
        if (found.byPlace <= weightTick * 2 && tick !== sentries.at(-1)) continue
        row('a near-band pose across a removal', backend, `ticks ${tick - 1} and ${tick}: ${found.before} sentries drawn by the posed mesh, then ${found.after}; of the ${found.kept} that stand at both, the furthest a pose's weight moved is ${round(found.byUnit, 4)}, where a tick moves one ${round(weightTick, 4)} at most; read by place in the mesh, as a pose taken from a row's place would be, the furthest is ${round(found.byPlace, 4)}`, found.kept >= 7 && found.after < found.before && found.byUnit <= weightTick + 1e-4 && found.byPlace > weightTick * 2)
        shown = true
        break
      }
      if (!shown) row('a near-band pose across a removal', backend, `no posed sentry was lost at the ticks ${JSON.stringify(sentries)}`, false)
      // And the mass's own units, at the tick its count falls from fifteen hundred: of so many the tier poses a
      // share, which a change of the count shifts by a little
      {
        const [before, after] = await Promise.all([take(backend, 'dressed', 2489), take(backend, 'dressed', 2490)])
        const found = shifted(before.seen.units, after.seen.units)
        const shift = (400 / found.after - 400 / found.before) / 0.05
        values[`removal-units-${backend}`] = found
        row("the mass's own poses across a loss", backend, `ticks 2489 and 2490: the near mesh draws ${found.before} units, then ${found.after}; of the ${found.kept} that stand at both, the furthest a pose's weight moved is ${round(found.byUnit, 4)}, where a tick moves one ${round(weightTick, 4)} at most and the share of so many that the tier poses shifts it by ${round(shift, 4)} more; read by place the furthest is ${round(found.byPlace, 4)}`, found.after < found.before && found.kept >= found.after * 0.9 && found.byUnit <= weightTick + shift + 1e-4)
      }

      // A squad's pose across the removal of one of its rows: the second group of soldiers, shot one by one. The
      // squad's leg moves by a tick's worth, and stands where its group's phase puts it; what the phase of the
      // squad's first row would have put it at is given beside it
      const second = 2
      const fallen = fallenOf(second, 2, 1400)
      let squadShown = false
      for (const tick of fallen.slice(0, 3)) {
        const [before, after] = await Promise.all([take(backend, 'dressed', tick - 1), take(backend, 'dressed', tick)])
        const [was, now] = [before.seen.squads[0], after.seen.squads[0]]
        if (!was || !now || now.count >= was.count) continue
        const moved = Math.abs(now.leg - was.leg)
        const off = Math.max(Math.abs(was.leg - legOf(before.seen.time, part(second * golden))), Math.abs(now.leg - legOf(after.seen.time, part(second * golden))))
        // Had the squad's phase been a row's own: the row that fell, and once it had fallen the first that stands
        const stands = new Set(now.phases.map((phase) => round(phase, 6)))
        const fell = was.phases.find((phase) => !stands.has(round(phase, 6)))
        const byRow = fell === undefined ? null : Math.abs(legOf(after.seen.time, now.phases[0]) - legOf(before.seen.time, fell))
        values[`removal-squad-${tick}-${backend}`] = { was, now, moved, off, fell, byRow }
        row("a squad's pose across the removal of one of its rows", backend, `ticks ${tick - 1} and ${tick}: the squad draws ${was.count} bodies, then ${now.count}; its skeleton's left leg stands at ${round(was.leg, 4)} and ${round(now.leg, 4)} radians, ${round(moved, 4)} apart, where a tick turns it ${round(legTick, 4)} at most, and ${round(off, 5)} at the furthest from where its group's phase puts it; the phases of its rows run from ${round(Math.min(...was.phases), 3)} to ${round(Math.max(...was.phases), 3)}, and had the squad marched by the phase of the row that fell, ${fell === undefined ? 'not found' : round(fell, 4)}, and then by its first row's, ${round(now.phases[0], 4)}, the leg would have moved ${byRow === null ? 'no telling how far' : round(byRow, 4)}`, moved <= legTick + 1e-3 && off < 0.002 && byRow !== null && byRow > legTick * 2)
        squadShown = true
        break
      }
      if (!squadShown) row("a squad's pose across the removal of one of its rows", backend, `no squad lost a row at the ticks ${JSON.stringify(fallen.slice(0, 3))}`, false)
    }

    if (parts.has('back')) {
      // After a run back's turn the rig stands the mass in the middle band. This look's units have no simpler
      // shape, so the near mesh draws the middle band's rows too, and the tier's poses with them
      const one = await take(backend, 'dressed', 3223)
      const sums = one.seen.units.each.map(([, ...weights]) => weights.reduce((sum, weight) => sum + weight, 0))
      row("poses on the way back from a run back's turn", backend, `tick 3223: data-instances units ${JSON.stringify(one.read.instances.units)} by band; the near mesh draws ${one.seen.units.count}, of which ${sums.filter((sum) => sum > 0.99).length} hold a pose in full and ${sums.filter((sum) => sum > 0.01 && sum <= 0.99).length} in part; ${one.name}`, null)
    }

    if (parts.has('cycle')) {
      // Twenty times the look is taken down and put up again, and the renderer's geometries and textures are
      // counted before and after. With the scenery left out they are the same. With it in, the count before holds
      // every form of every large piece, which the build ahead of a run's first tick hands the renderer, where a
      // look put up again in play has drawn only the form each piece stands at, and nothing of what stands out of
      // the picture: so there the count after is the lower, and it is read against the count after twice as many
      // cycles, which a leak would raise
      const cycled = async (query, cycles) => {
        await enter()
        const page = await chrome.page()
        try {
          await page.goto(`${madeUp}?level=dressed&pilot&seed=1&${query}&cycle=${cycles}${backend === 'webgl' ? '&webgl' : ''}`, `${stage}?.dataset.cycle`, 300000)
          const read = await page.attributes()
          return { cycle: read.cycle, look: read.look, backend: read.backend, tier: read.tier, tick: read.tick, trouble: page.log.filter(loud) }
        } finally {
          await page.close()
          leave()
        }
      }
      const sound = (one, cycles, tier) => one.backend === backend && one.tier === tier && one.look === 'made-up' && one.cycle.cycles === cycles && one.cycle.before[0] > 0 && one.cycle.before[1] > 0 && one.trouble.length === 0
      // After twenty cycles as after forty, no more than before, and the textures as before
      const steady = (twenty, forty) => twenty.cycle.after.join() === forty.cycle.after.join() && twenty.cycle.after[1] === twenty.cycle.before[1] && twenty.cycle.after[0] <= twenty.cycle.before[0]
      values[`cycle-${backend}`] = {}
      for (const tier of ['phone', 'mid', 'full']) {
        const [bare, twenty, forty] = await Promise.all([cycled(`at=20&tier=${tier}&without=scenery`, 20), cycled(`at=20&tier=${tier}`, 20), cycled(`at=20&tier=${tier}`, 40)])
        values[`cycle-${backend}`][tier] = { bare, twenty, forty }
        row(`with ?cycle=20 at the ${tier} tier, the scenery left out: data-cycle returns to where it began`, backend, `held at 20 seconds, tick ${bare.tick}: data-cycle ${JSON.stringify(bare.cycle)}, geometries and textures, before and after, with the poses, the squads, the shadows and the banked strip; ${bare.trouble.length} lines of trouble`, sound(bare, 20, tier) && bare.cycle.before.join() === bare.cycle.after.join())
        row(`with ?cycle=20 and ?cycle=40 at the ${tier} tier, the scenery in`, backend, `held at 20 seconds, tick ${twenty.tick}: data-cycle ${JSON.stringify(twenty.cycle)} and ${JSON.stringify(forty.cycle)}: the textures as before, and the geometries ${twenty.cycle.before[0] - twenty.cycle.after[0]} fewer after twenty cycles and ${forty.cycle.before[0] - forty.cycle.after[0]} fewer after forty`, sound(twenty, 20, tier) && sound(forty, 40, tier) && steady(twenty, forty))
      }
      // The same at a hold near the start, where more of the scenery stands in the picture; and once with the
      // stones' scatter left undisposed by the look, which the reading above must fail
      const [early, earlyTwice, leak, leakTwice] = await Promise.all([cycled('at=1.5&tier=full', 20), cycled('at=1.5&tier=full', 40), cycled('at=20&tier=full&leak=stones', 20), cycled('at=20&tier=full&leak=stones', 40)])
      values[`cycle-${backend}`].early = { early, earlyTwice }
      values[`cycle-${backend}`].leak = { leak, leakTwice }
      row('with ?cycle=20 and ?cycle=40 at the full tier, held at 1.5 seconds, the scenery in', backend, `tick ${early.tick}: data-cycle ${JSON.stringify(early.cycle)} and ${JSON.stringify(earlyTwice.cycle)}: the geometries ${early.cycle.before[0] - early.cycle.after[0]} fewer after twenty cycles and ${earlyTwice.cycle.before[0] - earlyTwice.cycle.after[0]} fewer after forty`, sound(early, 20, 'full') && sound(earlyTwice, 40, 'full') && steady(early, earlyTwice))
      row("the same reading with one scatter left undisposed by the look: the stones'", backend, `held at 20 seconds: data-cycle ${JSON.stringify(leak.cycle)} after twenty cycles and ${JSON.stringify(leakTwice.cycle)} after forty: the geometries ${leak.cycle.after[0]} and ${leakTwice.cycle.after[0]}, so the reading fails, as it should`, !steady(leak, leakTwice) && leakTwice.cycle.after[0] > leak.cycle.after[0])
    }
  }

  // The two backends against one another, at the same tick: the mass standing in its poses, and a moment of
  // Greenwood's own run with a mass of forty-five, a squad, the wood and the shadows in the picture
  if (parts.has('poses') && backends.length === 2) {
    for (const { what, level, tick, options } of [
      { what: 'a mass of sixty in its poses, standing', level: 'stilled', tick: 291, options: sixty },
      { what: "Greenwood's run at 20 seconds", level: 'dressed', tick: 1200, options: {} },
    ]) {
      const [gpu, gpuAgain, gl, glAgain] = await Promise.all([take('webgpu', level, tick, options), take('webgpu', level, tick, { ...options, again: true }), take('webgl', level, tick, options), take('webgl', level, tick, { ...options, again: true })])
      const floor = larger(await chrome.compare(gpu.picture, gpuAgain.picture), await chrome.compare(gl.picture, glAgain.picture))
      const across = await chrome.compare(gpu.picture, gl.picture)
      row(`WebGL 2 against WebGPU at the same tick: ${what}`, 'both', `${told(across, true)}, over the larger floor of the two, ${told(floor, true)}; data-instances ${JSON.stringify(gpu.read.instances.units)} and ${JSON.stringify(gl.read.instances.units)}; ${gpu.name} and ${gl.name}`, same(floor, across, true))
    }
  }
  if (parts.has('scatter') && backends.length === 2) {
    const [gpu, gl] = await Promise.all([take('webgpu', 'dressed', 90), take('webgl', 'dressed', 90)])
    row('scattered scenery, the same on both backends', 'both', `${JSON.stringify(gpu.seen.laid)} and ${JSON.stringify(gl.seen.laid)}`, JSON.stringify(gpu.seen.laid) === JSON.stringify(gl.seen.laid))
  }

  if (parts.has('heap')) {
    // Thirty seconds of the pilot's run of the level with guards all the way out, begun a second after it starts,
    // a sample each 1,024 bytes with what was collected kept: the bytes a tick under src, by layer, and every
    // function of the files of poses, squads, shadows, strips and the kit's makers that it names. Then every
    // allocation of the same span, eight seconds at a time, so that a sample's size is the size of what was made
    const built = /\/src\/core\/render\/(crowd\/(morph|squad)|shadows|strip\/(path|banked)|kit\/(scatter|large|figure|shapes))\.ts/
    const layer = (url) => (built.test(url) ? 'built here' : /\/src\/core\/rules\//.test(url) ? 'rules' : /\/src\/core\/render\//.test(url) ? 'render' : /\/src\/core\/(shell|input)\//.test(url) ? 'shell' : /\/src\//.test(url) ? 'other src' : /\/checks\/shots\/motion\/page\//.test(url) ? 'the page' : null)
    for (const [backend, flag] of backends) {
      const page = await chrome.page()
      try {
        const query = `${madeUp}?level=paraded&pilot&seed=1&tier=full${flag}`
        await page.goto(query, begun, 150000)
        await sleep(1000)
        const seconds = 30
        const samples = await page.heap(seconds, 1024)
        const then = await page.attributes()
        const sums = {}
        const namedHere = new Map()
        for (const sample of samples) {
          const where = layer(sample.url)
          if (!where) continue
          sums[where] = (sums[where] ?? 0) + sample.size
          if (where !== 'built here') continue
          const key = `${sample.name} ${sample.url.replace('/src/core/render/', '')}:${sample.line}`
          namedHere.set(key, (namedHere.get(key) ?? 0) + sample.size)
        }
        const perTick = Object.fromEntries(Object.entries(sums).map(([where, bytes]) => [where, round(bytes / (seconds * 60), 1)]))
        values[`heap-${backend}-thirty`] = { perTick, named: [...namedHere.entries()] }
        row(`heap: ${seconds} s of a pilot's run with poses and squads, a sample each 1,024 bytes`, backend, `bytes a tick by layer ${JSON.stringify(perTick)}; functions of the files of poses, squads, shadows, strips and the kit's makers: ${[...namedHere.entries()].map(([key, bytes]) => `${key} ${round(bytes / (seconds * 60), 1)}`).join('; ') || 'none'}; the read-out at the end, were it written: ${JSON.stringify(then?.result ?? null)}`, null)

        // Every allocation of eight seconds, the four windows end to end over the span the thirty seconds held.
        // Each is a load in a tab of its own, as the thirty seconds are: a second load in one tab comes to code
        // the engine has already made fast, and shows nothing of what a first load boxes while it is not. Of the
        // files built here a number the engine boxed, twelve bytes, passes. A sample of another size is listed by
        // its function for a reader to trace, as the earlier files of checks leave one no script can read, and
        // fails the row where one function makes it on a tenth of the window's ticks or more
        for (const [wait, said] of [[1000, 'first'], [9000, 'ninth'], [17000, 'seventeenth'], [25000, 'twenty-fifth']]) {
          const tab = await chrome.page()
          let every
          try {
            await tab.goto(query, begun, 150000)
            await sleep(wait)
            every = await tab.heap(8, 1)
          } finally {
            await tab.close()
          }
          const here = new Map()
          const elsewhere = new Map()
          const byFunction = new Map()
          for (const sample of every) {
            const where = layer(sample.url)
            if (!where || where === 'the page') continue
            if (where !== 'built here' && sample.size === 12) continue
            const of = `${sample.name} ${sample.url.replace('/src/core/', '')}:${sample.line}`
            const to = where === 'built here' ? here : elsewhere
            to.set(`${of} of ${sample.size} bytes`, (to.get(`${of} of ${sample.size} bytes`) ?? 0) + 1)
            if (where === 'built here' && sample.size !== 12) byFunction.set(of, (byFunction.get(of) ?? 0) + 1)
          }
          const often = [...byFunction.entries()].filter(([, count]) => count >= (8 * 60) / 10)
          values[`heap-${backend}-every-${said}`] = { here: [...here.entries()], elsewhere: [...elsewhere.entries()] }
          row(`heap: every allocation over 8 s of that run, from its ${said} second`, backend, `of ${every.length} samples, in the files built here: ${[...here.entries()].map(([key, count]) => `${key}, ${count} times`).join('; ') || 'none'}; of those, other than twelve bytes, by function: ${[...byFunction.entries()].map(([key, count]) => `${key}, ${count}`).join('; ') || 'none'}; elsewhere under src, other than twelve bytes: ${[...elsewhere.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([key, count]) => `${key}, ${count} times`).join('; ') || 'none'}`, often.length > 0 ? false : byFunction.size > 0 ? null : true)
        }
      } finally {
        await page.close()
      }
    }
  }

  if (parts.has('timing')) {
    // One tab at a time, over the whole of a pilot's run of the level with guards all the way out. A busy load
    // burns 8 ms at the start of every frame, which the read-out counts and is taken off here; the stand-in for
    // a phone is the phone tier with the CPU throttled four times
    const expected = played(plays.paraded).result
    const timed = async (query, throttle = 0) => {
      const page = await chrome.page()
      try {
        if (throttle) await page.throttle(throttle)
        await page.goto(`${madeUp}?${query}`, stage, 150000)
        await page.until(finished, 400000)
        const read = await page.attributes()
        return { frame: read.frameMs, step: read.stepMs, count: read.result.count, ticks: read.result.ticks, tier: read.tier, backend: read.backend, draws: read.draws }
      } finally {
        await page.close()
      }
    }
    for (const [backend, flag] of backends) {
      const run = `level=paraded&pilot&seed=1${flag}`
      const full = await timed(`${run}&tier=full&load=8`)
      const bare = await timed(`${run}&tier=full&load=8&variant=unnamed`)
      const phone = await timed(`${run}&tier=phone&load=8`)
      const throttled = await timed(`${run}&tier=phone`, 4)
      const less = (one) => [round(one.frame[0] - 8), round(one.frame[1] - 8, 1)]
      const standIn = round(Math.max(throttled.frame[0], 4 * (phone.frame[0] - 8)))
      const sound = [full, bare, phone, throttled].every((one) => one.backend === backend && one.count === expected.count && one.ticks === expected.ticks) && full.tier === 'full' && phone.tier === 'phone' && throttled.tier === 'phone'
      values[`timing-${backend}`] = { full, bare, phone, throttled, standIn, expected: { count: expected.count, ticks: expected.ticks } }
      row('the frame with poses and squads at the full tier', backend, `busy, less the 8 ms burnt in every frame: a mean of ${less(full)[0]} ms and a worst of ${less(full)[1]}; with the map off, by the variant that names no sun: ${less(bare)[0]} and ${less(bare)[1]}; data-step-ms ${JSON.stringify(full.step)}; the run ends on ${full.count} in ${full.ticks} ticks, the rules here on ${expected.count} in ${expected.ticks}`, sound ? null : false)
      row('the frame with poses at the phone stand-in', backend, `the phone tier busy, less the burn: a mean of ${less(phone)[0]} ms and a worst of ${less(phone)[1]}; CPU throttled 4 times: data-frame-ms ${JSON.stringify(throttled.frame)}, data-step-ms ${JSON.stringify(throttled.step)}; against the stand-in, the larger of the throttled mean and four times the busy one: ${standIn} ms, where the line is 16.7, and a worst frame of ${throttled.frame[1]} ms, where it is 33`, sound ? null : false)
    }
  }

  if (parts.has('timing')) {
    // What a large piece's change of form costs in a look put up again in play. The build ahead of a run's first
    // tick hands the renderer both forms of every piece; a look put up after the device is lost, at the fifth
    // second here, is built as it is drawn, so the second piece's full form is first built when the rig comes
    // to it, about tick 540. The longest wait between two frames from tick 480 to tick 620 is read on each
    // The loss of the device is asked for, and is said aloud
    const watched = async (more, name) => visit(`level=dressed&pilot&seed=1&at=${hold(640)}&tier=full&watch=480,620${more}`, name, 0, /device (was )?lost/i)
    const forms = (one) => JSON.stringify(one.seen.laid.filter(([kind]) => kind === 'LOD').map(([, level]) => level))
    const ahead = await watched('&webgl', 'form-built-ahead-webgl')
    const inPlay = await watched('&lose=5', 'form-built-in-play-webgl')
    values.form = { ahead: { gap: ahead.seen.gap, read: ahead.read }, inPlay: { gap: inPlay.seen.gap, read: inPlay.read } }
    row("a large piece's change of form, the look built ahead and the look put up again in play", 'webgl', `the longest wait between two frames from tick 480 to tick 620: ${round(ahead.seen.gap ?? -1, 1)} ms where the look was built ahead of the first tick, and ${round(inPlay.seen.gap ?? -1, 1)} ms where it was put up again at the fifth second, after the device was lost (data-backend ${inPlay.read.backend}, data-lost-tick ${inPlay.read.lostTick ?? 'not set'}); the forms at tick 640 ${forms(ahead)} and ${forms(inPlay)}`, inPlay.read.backend === 'webgl' && ahead.seen.gap !== null && inPlay.seen.gap !== null ? null : false)
  }

  if (!parts.has('look')) {
    row('every load read back the backend, the tier and the tick it asked for', 'both', `${misread.length ? misread.slice(0, 6).join('; ') : `${loads.size} loads, none amiss`}; shots that came back torn and were taken again: ${torn.length}`, misread.length === 0)
    row('the console of every load', 'both', troubles.length ? troubles.slice(0, 6).join('; ') : 'no error, no warning and no request that failed', troubles.length === 0)
  }
} finally {
  await chrome.close()
  rmSync(pageFolder, { recursive: true, force: true })
}

const suffix = given.length > 0 ? `-${[...narrowed, ...parts].join('-')}` : ''
writeFileSync(`${shots}table${suffix}.md`, `| Check | Where | Numbers | |\n| --- | --- | --- | --- |\n${rows.join('\n')}\n`)
writeFileSync(`${shots}values${suffix}.json`, JSON.stringify(values, null, 1))
console.log(`\n${rows.length} rows, ${failed ? 'some FAILED' : 'none failed'}; the table and the values are in ${shots}`)
exit(failed ? 1 : 0)
