import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { emissive, mrt, output, pass, positionWorld, smoothstep, uniform, vec4 } from 'three/tsl'
import { BlendMode, ConvertNode, MaterialBlending, RenderPipeline, Vector2, Vector3 } from 'three/webgpu'
import type { Camera, Light, MRTNode, Node, PassNode, RenderTarget } from 'three/webgpu'
import type { MakeDrawer } from './drawer.ts'
import { farOff } from './kit/nodes.ts'
import type { LookContext } from './look.ts'
import { variantOf } from './looks/plain.ts'
import type { StripShape } from './strip/shape.ts'

// The pipeline draws the picture to the screen: the scene, the glow of its emitters over it, and then whatever
// the look draws over the whole picture. It is the last drawer of the stage's list, and presents every frame in
// place of the renderer's own render of the scene. It is made again each time the stage takes something up,
// and taken down with what it was made for, so nothing of one look's is left under the next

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

// The glow: how strong it is laid over the picture, and how far it spreads, 0 to 1. Only what a material emits
// glows, so there is no brightness to pass first
const glowStrength = 1
const glowRadius = 0.5
// How much of the way out to where sight ends an emitter still glows whole, as the scene's own fog fades the
// picture: past where sight ends nothing glows
const lit = 0.7

// A node handed on as any node is read as a colour
const colourOf = (node: Node): Node<'vec4'> => new ConvertNode<'vec4'>(node, 'vec4')

// What the scene is drawn into beside its colour: what each thing emits, which alone glows. It is made once for
// the page, and each pipeline takes it. What is emitted is laid as its material lays its colour, so that
// something drawn part clear, a label or a spark, covers the glow behind it only as far as it covers the
// picture; and it fades with the mass's sight as the picture does, by the two numbers the pipeline in hand
// writes here every frame
const sight = uniform(farOff)
const centre = uniform(new Vector3())
let channels: MRTNode | null = null
function channelsOf(): MRTNode {
  if (!channels) {
    const seen = smoothstep(sight.mul(lit), sight, positionWorld.distance(centre)).oneMinus()
    channels = mrt({ output, emissive: vec4(emissive.mul(seen), output.a) })
    channels.setBlendMode('emissive', new BlendMode(MaterialBlending))
  }
  return channels
}

// What one pipeline is made of
interface Built {
  readonly pipeline: RenderPipeline
  readonly scenePass: PassNode
  // Every node the picture is made by, each to be taken down once
  readonly nodes: ReadonlySet<Node>
}

export const pipeline: MakeDrawer = (context) => {
  const { renderer, scene, camera, events, play } = context
  const size = new Vector2()

  let built: Built | null = null
  let shape: StripShape | null = null
  // The names of the look's nodes that were not drawn as the look gives them
  let plain: string[] = []
  // Whether what was taken is a run that has not begun, which the stage builds before it draws
  let ahead = false
  // Where the renderer was drawing before it was pointed at the scene's pass, while it is
  let aimed: { readonly target: RenderTarget | null; readonly channels: MRTNode | null } | null = null

  // The stage builds a run that has not begun by handing the scene to the renderer's own build, which builds
  // for whatever the renderer is then drawing into. The scene is only ever drawn into the pass, so for that
  // build the renderer is pointed at the pass, set up as the pass sets itself up before it draws, and is put
  // back the next time this drawer is asked for anything
  function aim(): void {
    if (!built || aimed) return
    const { scenePass } = built
    aimed = { target: renderer.getRenderTarget(), channels: renderer.getMRT() }
    scenePass.renderTarget.samples = renderer.samples
    renderer.getDrawingBufferSize(size)
    scenePass.setSize(size.x, size.y)
    renderer.setRenderTarget(scenePass.renderTarget)
    renderer.setMRT(scenePass.getMRT())
  }
  function release(): void {
    if (!aimed) return
    renderer.setRenderTarget(aimed.target)
    renderer.setMRT(aimed.channels)
    aimed = null
  }

  function clear(): void {
    release()
    if (built) {
      built.pipeline.dispose()
      for (const node of built.nodes) node.dispose()
    }
    built = null
    plain = []
    ahead = false
  }

  return {
    take(taken) {
      clear()
      const look = context.look()
      const quality = look.quality
      shape = look.shape

      // The scene, drawn once into a pass: its colour, its depth, and beside them what it emits where the tier
      // draws the glow
      const scenePass = pass(scene, camera)
      const sceneColour = scenePass.getTextureNode('output')
      let colour: Node<'vec4'> = sceneColour
      let glow: Node<'vec4'> = vec4(0, 0, 0, 0)
      if (quality.pipeline.bloom) {
        scenePass.setMRT(channelsOf())
        glow = bloom(scenePass.getTextureNode('emissive'), glowStrength, glowRadius)
        colour = vec4(sceneColour.rgb.add(glow.rgb), sceneColour.a)
      }
      const handed: ScenePass = { colour, glow, depth: scenePass.getTextureNode('depth').r, viewZ: scenePass.getViewZNode(), camera, sun: context.drawers.scene.sun }

      // The look's own nodes over that, the first so many of them as the tier draws, in the order the look
      // names them. One the options leave out, or that could not be made, is passed over
      const recipe = variantOf(taken.look, taken.variant)?.pipeline ?? taken.look?.pipeline
      let picture: Node<'vec4'> = colour
      for (const [name, make] of Object.entries(recipe ?? {}).slice(0, Math.max(0, quality.pipeline.nodes))) {
        const named = `pipeline.${name}`
        if (taken.options.without === named) {
          plain.push(named)
          continue
        }
        try {
          picture = colourOf(make(look, handed, picture))
        } catch (error) {
          events.failed(named, error)
          plain.push(named)
        }
      }

      const nodes = new Set<Node>([scenePass])
      picture.traverse((node) => void nodes.add(node))
      built = { pipeline: new RenderPipeline(renderer, picture), scenePass, nodes }
      ahead = taken.run !== null && taken.run.tick === 0
    },
    draw() {
      release()
      if (ahead) {
        ahead = false
        aim()
      }
      // Where the glow fades with sight, as the scene's fog has it: about the mass's centre as it is drawn
      sight.value = Math.min(play.sight, farOff)
      const at = play.centre
      if (shape) shape.place(at.lastS + (at.s - at.lastS) * play.alpha, at.lastX + (at.x - at.lastX) * play.alpha, 0, centre.value)
    },
    present() {
      release()
      if (built) built.pipeline.render()
      else renderer.render(scene, camera)
    },
    count(out) {
      for (const name of plain) out.plain.push(name)
    },
    dispose() {
      clear()
      shape = null
    },
  }
}
