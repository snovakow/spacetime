import { kinds } from '../../rules/registry.ts'
import type { ElementId } from '../../rules/registry.ts'
import type { HazardState, World } from '../../rules/world.ts'
import type { Footprint } from '../../rules/elements/element.ts'
import type { MakeDrawer } from '../drawer.ts'
import { area } from './footprints/area.ts'
import { bar } from './footprints/bar.ts'
import { line } from './footprints/line.ts'
import { ring } from './footprints/ring.ts'
import type { Prop, PropSkin } from './skin.ts'
import { stubSkin } from './skin.ts'

// The hazards, drawn from the rules' own list: the level's own, then each boss's attacks in turn. A look gives a
// skin for each kind of element, and where it gives none a hazard is drawn plainly by its footprint, the one shape
// the drawing knows an element by. An element not built yet has no footprint, and draws nothing

// Whether an id is one of the elements' table, built or not
const isElement = (id: string): id is ElementId => Object.hasOwn(kinds.elements, id)

// The plain form of each footprint
const plainOf: Readonly<Record<Footprint, PropSkin<HazardState>>> = { ring, bar, area, line, none: stubSkin }

// One skin as it is built: its name among the look's things, whether the plain form stands in for it, and what
// it draws with
interface Dressed {
  readonly name: string
  readonly plain: boolean
  readonly prop: Prop<HazardState>
}

export const hazards: MakeDrawer = (context) => {
  let world: World | null = null
  let dressed: Dressed[] = []
  // For each hazard of the list, the skin that draws it
  let skins: Dressed[] = []

  function clear(): void {
    for (const one of dressed) {
      one.prop.object.removeFromParent()
      one.prop.dispose()
    }
    dressed = []
    skins = []
    world = null
  }

  function write(): void {
    if (!world) return
    const list = world.hazards
    for (let place = 0; place < list.length; place++) skins[place].prop.set(place, list[place])
  }

  return {
    take(taken) {
      clear()
      const run = taken.run
      if (!run || run.world.hazards.length === 0) return
      const look = context.look()
      const list = run.world.hazards
      const play = run.level.play
      // The kind of each hazard, in the order the rules list them
      const named: string[] = [...(play.hazards ?? []).map((one) => one.kind), ...(play.bosses ?? []).flatMap((one) => one.attacks.map((attack) => attack.kind))]
      const given = taken.look?.skins?.hazards
      // A skin is built once for each kind the level uses, with room for the whole list, and is handed only the
      // hazards of that kind, each at its own place in the list
      skins = list.map((_, place) => {
        const id = named[place] ?? ''
        const name = `skins.hazards.${id}`
        const built = dressed.find((one) => one.name === name)
        if (built) return built
        const skin = taken.options.without === name || !isElement(id) ? undefined : given?.[id]
        let prop: Prop<HazardState> | null = null
        if (skin) {
          try {
            prop = skin(look, list.length)
          } catch (error) {
            context.events.failed(name, error)
          }
        }
        const element = isElement(id) ? kinds.elements[id] : null
        const footprint: Footprint = element?.built ? element.footprint : 'none'
        const one: Dressed = { name, plain: prop === null, prop: prop ?? plainOf[footprint](look, list.length) }
        context.scene.add(one.prop.object)
        one.prop.show(list.length)
        dressed.push(one)
        return one
      })
      world = run.world
      write()
    },
    draw(frame) {
      if (!world) return
      if (frame.stepped) write()
      for (let at = 0; at < dressed.length; at++) dressed[at].prop.update?.()
    },
    count(out) {
      for (const one of dressed) if (one.plain) out.plain.push(one.name)
    },
    dispose: clear,
  }
}
