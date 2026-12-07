// Not built yet.
import type { Camera, Light, Node } from 'three/webgpu'
import { stubDrawer } from './drawer.ts'
import type { LookContext } from './look.ts'

// The pipeline draws the picture to the screen: the scene, the glow of its emitters over it, and then whatever
// the look draws over the whole picture. This file holds what a look gives it. Until the pipeline is built the
// renderer draws the scene as it is, and a look's nodes are not drawn

// What a look's node is handed of the scene as it was drawn
export interface ScenePass {
  // The scene's colour, with the glow of its emitters already over it
  readonly colour: Node<'vec4'>
  // That glow alone, for a node that spreads the scene's light further, as a flare or a streak does. Nothing
  // where the tier draws no glow
  readonly glow: Node<'vec4'>
  // The scene's depth as it was drawn, and how far from the camera along its view each pixel lies
  readonly depth: Node<'float'>
  readonly viewZ: Node<'float'>
  readonly camera: Camera
  // The light the look names as its sun, where it names one
  readonly sun: Light | null
}

// One thing drawn over the whole picture: it is handed the context, the scene's pass and the picture as the node
// before it left it, and gives the picture as it leaves it. One that gives back what it was handed draws nothing,
// as a node does at a tier too low for it. Each is a pass, so a look keeps its chain short. It reads the run as
// every part does, from the context's view, and brightens the whole picture only by the flash the view allows.
// What it makes of the renderer's is reached from the node it gives, and is taken down with the pipeline
export type PipelineNode = (context: LookContext, pass: ScenePass, before: Node<'vec4'>) => Node

// A look's nodes by name, in the order they are drawn: the first is handed the scene's colour, and each one
// after it what the one before gave. A tier draws the first so many of them, and a name is what the read-out
// and the address know a node by, as pipeline.streaks. A variant's recipe stands in place of the look's whole
export type PipelineRecipe = Readonly<Record<string, PipelineNode>>

export const pipeline = stubDrawer
