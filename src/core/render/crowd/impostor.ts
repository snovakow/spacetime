import { dFdx, dFdy, float, step, texture, uv } from 'three/tsl'
import { AmbientLight, Color, CustomBlending, DirectionalLight, HalfFloatType, HemisphereLight, LightProbe, LinearFilter, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RenderTarget, Scene, ZeroFactor } from 'three/webgpu'
import type { Light } from 'three/webgpu'
import type { StageContext } from '../drawer.ts'
import type { CrowdShape, CrowdSkin, InstanceNodes } from './skin.ts'

// The far band draws a sprite in place of a shape: a card whose picture is the skin's own shape, rendered once
// into a render target as the rig sees what stands far off, for a look, a tier and a backend. The picture is of
// the shape at rest, lit by the scene's own lights; the skin's motion then moves the card as it moves the shape,
// so a sprite hops in step with the shape it stands for

// A sprite's card, which the drawer draws as it draws any shape, and takes down with dispose
export interface Impostor extends CrowdShape {
  dispose(): void
}

// The angle the picture is taken from, up from the strip. The rig stands eight to sixteen units over the strip
// and the far band begins seventy off, so what stands in it is seen from three to thirteen degrees up
const elevation = 10 * (Math.PI / 180)
// The pixels of the picture's longer side, and the clear pixels kept round the shape. A sprite is drawn a few
// pixels tall, so the picture is far finer than what is seen of it
const pixels = 128
const border = 2
// Where in a pixel of the screen a card is tested against its picture, as shares of the pixel from its middle:
// the four places a screen with four samples to the pixel takes its own samples at. A mesh's edge is softened
// by how many of them it covers, so a card that is tested at the same four has the edge a mesh would have
const places: readonly (readonly [number, number])[] = [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]]
// The least share of those places that must fall on the shape for a pixel of the card to be drawn at all
const least = 0.1

// The sprite of a skin, from the shape the drawer already built of it, or null where the shape has no size to
// take a picture of. The card stands upright in the strip's own frame and faces its near end, as the rig does,
// so it needs no turning: seen from the picture's own angle it covers what the shape covers
export const createImpostor: (stage: StageContext, skin: CrowdSkin, shape: CrowdShape, instance: InstanceNodes) => Impostor | null = (stage, _skin, shape) => {
  const renderer = stage.renderer
  shape.geometry.computeBoundingBox()
  const box = shape.geometry.boundingBox
  if (!box || box.isEmpty()) return null

  // The shape's reach in the picture: across it, up it, and towards whoever looks. The shape faces its own z,
  // and is looked at from that side and from above
  const sin = Math.sin(elevation)
  const cos = Math.cos(elevation)
  const left = box.min.x
  const right = box.max.x
  const bottom = box.min.y * cos - box.max.z * sin
  const top = box.max.y * cos - box.min.z * sin
  const nearest = box.max.y * sin + box.max.z * cos
  const furthest = box.min.y * sin + box.min.z * cos
  const reach = Math.max(right - left, top - bottom)
  if (!(reach > 0)) return null

  // The picture's size in pixels, and what it frames in the shape's own units, about the middle of its reach
  const perUnit = pixels / reach
  const width = Math.ceil((right - left) * perUnit) + 2 * border
  const height = Math.ceil((top - bottom) * perUnit) + 2 * border
  const halfAcross = width / perUnit / 2
  const halfUp = height / perUnit / 2
  const midAcross = (left + right) / 2
  const midUp = (bottom + top) / 2

  const camera = new OrthographicCamera(midAcross - halfAcross, midAcross + halfAcross, midUp + halfUp, midUp - halfUp, 0.5, nearest - furthest + 1.5)
  camera.position.set(0, sin * (nearest + 1), cos * (nearest + 1))
  camera.lookAt(0, 0, 0)

  // The shape as it stands at rest: its own material, less the laying on the strip that the drawer gave it. It
  // draws the one instance its geometry's buffer starts with, whose every number is still nothing
  const still = shape.material.clone()
  still.positionNode = null
  const model = new Mesh(shape.geometry, still)
  model.count = 1
  model.frustumCulled = false
  const lit = new Scene()
  lit.add(model)
  lit.environment = stage.scene.environment
  lit.environmentNode = stage.scene.environmentNode

  // The scene's lights that fall the same way wherever a thing stands, each as it stands now. A light with a
  // place of its own, a torch, is left out: what stands far off is not in it
  const lights: Light[] = []
  stage.scene.updateMatrixWorld()
  stage.scene.traverse((object) => {
    if (!(object instanceof AmbientLight || object instanceof HemisphereLight || object instanceof DirectionalLight || object instanceof LightProbe)) return
    const copy = object.clone(false)
    object.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale)
    copy.castShadow = false
    if (copy instanceof DirectionalLight && object instanceof DirectionalLight) {
      copy.target.position.setFromMatrixPosition(object.target.matrixWorld)
      lit.add(copy.target)
    }
    lit.add(copy)
    lights.push(copy)
  })

  // Half floats, so that a shape brighter than white keeps its glow. No smaller levels are made: the picture is
  // always read at its full size
  const target = new RenderTarget(width, height, { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter })
  const before = renderer.getRenderTarget()
  const colour = renderer.getClearColor(new Color())
  const alpha = renderer.getClearAlpha()
  try {
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.render(lit, camera)
  } catch (error) {
    target.dispose()
    throw error
  } finally {
    renderer.setRenderTarget(before)
    renderer.setClearColor(colour, alpha)
    still.dispose()
    for (const light of lights) light.dispose()
  }

  // The card: the picture's frame, stood upright with the shape's foot at its own, and as much taller as makes
  // it cover the frame when it is seen from the picture's angle
  const geometry = new PlaneGeometry(2 * halfAcross, (2 * halfUp) / cos).translate(midAcross, midUp / cos, 0)
  geometry.deleteAttribute('normal')
  // A render target's rows run from its top on either backend, and a plane's own from its foot, so the picture
  // is looked up turned over. It is read at the four places of each pixel of the screen. A pixel of the picture
  // holds the shape's colour times how much of it the shape covers, so the four add up to the colour of what
  // they found times how many found the shape: the colour is had back by dividing, and the count is how much
  // of the screen's pixel the card covers, which the screen's own samples then take as a mesh's edge is taken,
  // with no sorting
  const at = uv().flipY()
  const across = dFdx(at)
  const down = dFdy(at)
  const spots = places.map(([x, y]) => at.add(across.mul(x)).add(down.mul(y)))
  const found = spots.map((spot) => texture(target.texture, spot).level(float(0)))
  const sum = found[0].add(found[1]).add(found[2]).add(found[3])
  // The share is counted of the places that lie on the card, and not of all four: the screen keeps, of the
  // samples a share stands for, only those the card itself covers, so a card smaller than a pixel would
  // otherwise be drawn thinner than its shape, and a horde seen from far off would let the strip through
  const onCard = spots.map((spot) => step(0, spot.x).mul(step(spot.x, 1)).mul(step(0, spot.y)).mul(step(spot.y, 1)))
  const share = sum.a.div(onCard[0].add(onCard[1]).add(onCard[2]).add(onCard[3]).max(1))
  // A material that hands its opacity to the screen's samples also writes it to the picture, where a mesh
  // writes 1, and the page then shows through every part-covered pixel of a card. So the card's colour is
  // written as it is and its opacity is laid over what is there, which leaves an opaque picture opaque
  const material = new MeshBasicNodeMaterial({ alphaToCoverage: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor })
  material.colorNode = sum.rgb.div(sum.a.max(1e-3))
  material.opacityNode = share
  material.maskNode = share.greaterThan(least)

  return {
    geometry,
    material,
    dispose() {
      target.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
