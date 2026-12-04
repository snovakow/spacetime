// Not built yet.
import type { Camera, Light, Node } from 'three/webgpu'
import { stubDrawer } from './drawer.ts'
import type { LookContext } from './look.ts'

// The pipeline draws the picture to the screen: the scene, the glow of its emitters over it, and then whatever
// the look draws over the whole picture. This is the first form of what a look gives it, and it is settled with
// the rest of the kit. Until the pipeline is built the renderer draws the scene as it is

// What a look's node is handed of the scene as it was drawn
export interface ScenePass {
  // The scene's colour, with the glow of its emitters already over it
  readonly colour: Node<'vec4'>
  // The scene's depth as it was drawn, and how far from the camera along its view each pixel lies
  readonly depth: Node<'float'>
  readonly viewZ: Node<'float'>
  readonly camera: Camera
  // The light the look names as its sun, where it names one
  readonly sun: Light | null
}

// One thing drawn over the whole picture: it is handed the context, the scene's pass and the picture as the node
// before it left it, and gives the picture as it leaves it. One that gives back what it was handed draws nothing,
// as a node does at a tier too low for it. Each is a pass, so a look keeps its chain short
export type PipelineNode = (context: LookContext, pass: ScenePass, before: Node<'vec4'>) => Node

// A look's nodes by name, in the order they are drawn
export type PipelineRecipe = Readonly<Record<string, PipelineNode>>

export const pipeline = stubDrawer
