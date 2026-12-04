// Not built yet.
import type { Camera, Scene, WebGPURenderer } from 'three/webgpu'
import type { SequencePlay } from '../game/sequence.ts'
import type { Run } from '../rules/run.ts'
import type { Look } from './look.ts'
import type { Tier } from './quality.ts'

// The stage draws the picture. It is made for a renderer, a scene and a camera, is handed the run, a sequence, a
// look and its options as they change, and takes up what it was handed at the start of its next frame. It is
// plain TypeScript: nothing here knows React. The run in play is not the stage's, so a run outlives its stage

// What the stage tells whoever made it
export interface StageEvents {
  // What it was handed is built and has been drawn once, by the look's id, or 'plain'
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
  // Takes up what was handed since the last frame, then draws one frame at the clock of what it draws
  render(): void
  // Writes over every part of out
  counts(out: DrawCounts): void
  dispose(): void
}

export const createStage: (renderer: WebGPURenderer, scene: Scene, camera: Camera, events: StageEvents) => Stage = () => {
  throw new Error('The stage is not built yet.')
}
