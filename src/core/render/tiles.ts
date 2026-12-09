import { CanvasTexture, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu'
import type { Texture } from 'three/webgpu'
import { float, floor, fract, int, max, mix, mod, texture, uv as surface, vec2, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { bake, columnSize } from '../canvas/bake.ts'
import type { Readable } from '../canvas/bake.ts'
import { admits } from '../canvas/budget.ts'
import type { Held } from '../canvas/budget.ts'
import { frameTicks, frames } from '../canvas/loop.ts'
import { difference, seam } from '../canvas/measure.ts'
import { drawTile } from '../canvas/tile.ts'
import type { DrawnTile, TileSpec } from '../canvas/tile.ts'
import type { StageContext, Taken } from './drawer.ts'
import { madeFor } from './keep.ts'
import type { TilesMadeFor } from './keep.ts'
import type { Palette } from './look.ts'
import { variantOf } from './looks/plain.ts'
import type { Quality } from './quality.ts'
import type { DrawCounts } from './stage.ts'

// A look's tiles as textures. A tile is made the first time a part asks for it, at the tier's quality: drawn
// live on a canvas that is sent to the GPU only on a step it changed, or, where the tier bakes, drawn once over
// its whole loop into one array texture of 64 frames that a shader plays by blending each frame with the next,
// with no canvas work in a frame. Either way a part reads it through the same node

export interface Tiles {
  // A tile's picture, by its name among the tiles of the look and of the variant drawn, read at a place across
  // it or at the surface's own where none is given; a place past the tile's edge reads the tile again, since it
  // repeats. It is the same call whether the tile is drawn live or played from a baked loop. A tile is made the
  // first time a part asks for it, so one that no part asks for costs nothing, and a look's limits bind what is
  // made: a moving tile asked for past the two a look may have, or one that would take the look's tiles past
  // the bytes its tier allows, is refused, and the stage says so. A tile that is refused, that the look does
  // not name or that the address asks to be left out is clear
  node(name: string, uv?: Node<'vec2'>): Node<'vec4'>
}

// The tiles of the look in hand, as the stage holds them
export interface LaidTiles extends Tiles {
  // What they were made for, which the stage asks at each take whether they still serve
  readonly made: TilesMadeFor
  // Draws each moving tile that is due at this tick, and sends the renderer what changed
  step(tick: number): void
  // Fills the seam and the loop, where they were measured
  count(out: DrawCounts): void
  dispose(): void
}

// One tile as it was made: a live one with its canvas, or a baked one, or one refused, which draws clear
interface Made {
  readonly texture: Texture | null
  // A live tile that moves, brought on at each step
  readonly live: { readonly tile: DrawnTile; readonly texture: CanvasTexture<OffscreenCanvas> } | null
  readonly loop: number
  readonly baked: boolean
  // Drawn as light on black, and laid clear where it is black
  readonly light: boolean
  // Its seam and loop, where they were measured, else -1
  readonly seam: number
  readonly loopDifference: number
}

// A canvas of the kit's, made where the page can, and its context. One read often is kept off the GPU, which
// a canvas read back every frame of a bake would otherwise stall on
function canvasOf(size: number, readOften: boolean): { canvas: OffscreenCanvas; context: Readable } {
  const canvas = new OffscreenCanvas(size, size)
  const context = canvas.getContext('2d', { willReadFrequently: readOften })
  if (!context) throw new Error('A tile needs a 2D canvas, and the page gave none.')
  return { canvas, context }
}

// A tile measured on a canvas of its own, so that the canvas it is shown from is left as it is, and of the same
// kind, so that it is the picture shown that is measured: its first frame's seam, and that frame against the
// frame a whole loop of steps later
function measured(spec: TileSpec, size: number, palette: Palette, tick: number, still: boolean): { seam: number; loop: number } {
  const { context } = canvasOf(size, false)
  const tile = drawTile(spec, context, size, palette, { still })
  tile.to(tick)
  const first = context.getImageData(0, 0, size, size).data
  // A whole loop on, in two halves, since a step to the same tick a loop later is no step at all
  tile.to(tick + tile.loop / 2)
  tile.to(tick + tile.loop)
  return { seam: seam(first, size), loop: difference(first, context.getImageData(0, 0, size, size).data) }
}

// What a making of the tiles of what was taken reads, at a tier's quality: the look, the variant of it drawn, the
// options a tile reads and the tier's tiles
export const tilesFor = (taken: Taken, quality: Quality): TilesMadeFor => madeFor(taken.look, variantOf(taken.look, taken.variant), taken.options, quality)

// The tiles of what was taken, at a tier's quality, in the palette already laid for it. It is asked while the
// look's context is being made, so it does not ask the stage's context for that. What it reads of the options is
// read now, as it was taken, since a tile is made when a part first asks for it and a set is kept across takes
export const createTiles = (stage: StageContext, taken: Taken, palette: Palette, quality: Quality): LaidTiles => {
  const madeWith = tilesFor(taken, quality)
  const specs: Readonly<Record<string, TileSpec>> = { ...taken.look?.tiles, ...variantOf(taken.look, taken.variant)?.tiles }
  const { reduceMotion: still, without, measure } = madeWith
  const made = new Map<string, Made>()
  // What the look's tiles hold on the GPU so far, and how many of them move
  const held: Held[] = []
  let moving = 0
  // The names drawn plain, as the address asks or as a tile was refused
  const plain: string[] = []
  const clear = vec4(0, 0, 0, 0)
  // Baked loops sent to the GPU and still held in the page's memory
  const uploaded = new Set<DataArrayTexture>()
  // The live tiles that move, which a step goes through by place so that a frame makes nothing
  const stepping: NonNullable<Made['live']>[] = []

  const refuse = (name: string, why: string): Made => {
    stage.events.failed(`tiles.${name}`, new Error(why))
    plain.push(`tiles.${name}`)
    return { texture: null, live: null, loop: 0, baked: false, light: false, seam: -1, loopDifference: -1 }
  }

  const make = (name: string): Made => {
    if (without === `tiles.${name}`) {
      plain.push(`tiles.${name}`)
      return { texture: null, live: null, loop: 0, baked: false, light: false, seam: -1, loopDifference: -1 }
    }
    const spec = specs[name]
    if (!spec) return refuse(name, `The look names no tile '${name}'.`)
    const moves = spec.moves && !(still && spec.still !== undefined)
    if (moves && moving >= 2) return refuse(name, `A look may have two moving tiles, and '${name}' would be a third.`)
    // A look's first moving tile is drawn at the tier's size and its second at the second size; a tile that does
    // not move at the first
    const size = moves && moving === 1 ? quality.tiles.second : quality.tiles.size
    const bakes = moves && !quality.tiles.live
    const wants: Held = { size, layers: bakes ? frames : 1 }
    if (!admits(held, wants)) return refuse(name, `The tile '${name}' would take the look's tiles past what they may hold.`)
    held.push(wants)
    const slot = moves && moving === 1 ? 1 : 0
    if (moves) moving++
    const tick = stage.play.tick

    if (bakes) {
      // Baked on canvases kept off the GPU. At a baked loop's small sizes the GPU's canvas draws a long thin stroke a
      // little differently from one step to the next, as it chooses, so ribbons would not meet themselves to the
      // byte; off the GPU every technique does, at every size. A live tile, at 512 or 1,024, is drawn on the GPU,
      // where every technique meets itself too
      const { canvas, context } = canvasOf(size, true)
      const column = new OffscreenCanvas(columnSize(size).width, columnSize(size).height).getContext('2d', { willReadFrequently: true })
      if (!column) throw new Error('A tile needs a 2D canvas, and the page gave none.')
      const baked = bake(spec, context, canvas, column, size, palette)
      const array = new DataArrayTexture(baked.data, size, size, frames)
      array.colorSpace = SRGBColorSpace
      array.wrapS = RepeatWrapping
      array.wrapT = RepeatWrapping
      array.magFilter = LinearFilter
      array.minFilter = LinearMipmapLinearFilter
      array.generateMipmaps = true
      array.needsUpdate = true
      // Once it is on the GPU the loop is not held a second time in the page's memory. It is let go at the step
      // after its upload, not in it: on WebGPU the renderer sends a new texture twice in its first frame
      array.onUpdate = () => {
        uploaded.add(array)
      }
      return { texture: array, live: null, loop: baked.loop, baked: true, light: spec.light === true, seam: measure ? baked.seam : -1, loopDifference: measure ? baked.loopDifference : -1 }
    }

    const { canvas, context } = canvasOf(size, false)
    const tile = drawTile(spec, context, size, palette, { slot, still })
    tile.to(tick)
    const live = new CanvasTexture(canvas)
    live.colorSpace = SRGBColorSpace
    live.wrapS = RepeatWrapping
    live.wrapT = RepeatWrapping
    live.minFilter = LinearMipmapLinearFilter
    live.generateMipmaps = true
    const measures = measure ? measured(spec, size, palette, tick, still) : null
    return {
      texture: live,
      live: moves ? { tile, texture: live } : null,
      loop: tile.loop,
      baked: false,
      light: spec.light === true,
      seam: measures ? measures.seam : -1,
      loopDifference: measures ? measures.loop : -1,
    }
  }

  return {
    made: madeWith,
    node(name, uv) {
      let tile = made.get(name)
      if (!tile) {
        tile = make(name)
        made.set(name, tile)
        if (tile.live) stepping.push(tile.live)
      }
      if (!tile.texture) return clear
      const at = uv ?? surface()
      let read: Node<'vec4'>
      if (!tile.baked) read = texture(tile.texture, at)
      else {
        // A baked loop's frames lie top row first, as the canvas is read, so the surface is read from the top
        // down. The frame shown is the one at or before the instant drawn, blended with the next by how far past it
        const place = vec2(at.x, float(1).sub(at.y))
        const every = frameTicks(tile.loop)
        const instant = mod(stage.nodes.tick.add(stage.nodes.alpha), tile.loop).div(every)
        const first = floor(instant)
        const second = mod(first.add(1), frames)
        read = mix(texture(tile.texture, place).depth(int(first)), texture(tile.texture, place).depth(int(second)), fract(instant))
      }
      if (!tile.light) return read
      // Light on black, laid clear: as solid as its brightest channel, its colour over that, nought where black
      const solid = max(read.r, max(read.g, read.b))
      return vec4(read.rgb.div(max(solid, 1e-4)), solid)
    },
    step(tick) {
      if (uploaded.size > 0) {
        for (const array of uploaded) array.image.data = null
        uploaded.clear()
      }
      for (let place = 0; place < stepping.length; place++) {
        const live = stepping[place]
        if (live.tile.to(tick)) live.texture.needsUpdate = true
      }
    },
    count(out) {
      for (const name of plain) out.plain.push(name)
      for (const tile of made.values()) {
        if (tile.seam >= 0) out.seam = Math.max(out.seam, tile.seam)
        if (tile.loopDifference >= 0) out.loop = Math.max(out.loop, tile.loopDifference)
      }
    },
    dispose() {
      for (const tile of made.values()) tile.texture?.dispose()
      made.clear()
      stepping.length = 0
      uploaded.clear()
      held.length = 0
      moving = 0
      plain.length = 0
    },
  }
}
