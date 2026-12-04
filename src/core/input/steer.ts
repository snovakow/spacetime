import type { Intent } from '../rules/run.ts'

// Steering is one finger: a drag across the stage's wrapper steers, and one up or down it is the pace's gesture.
// The keys do the same. It listens to the wrapper's own pointer events, so nothing of the scene is picked
export interface Steer {
  // What the player asks for now, which the one frame hands to the run. One object, written as the player moves
  readonly intent: Intent
  // Whether the player has steered since it was made, by pointer or by key
  readonly steered: boolean
  // Listens on the stage's wrapper, and to the keys, and gives the way to stop listening
  attach(wrapper: HTMLElement): () => void
  // Moves the intent on by a frame's seconds: a key that is held steers at a steady rate, and the pace's gesture
  // falls back to nothing once let go
  update(seconds: number): void
  // Steers for the strip's middle again, and lets the pace go: asked as a run begins
  reset(): void
}

// The drag is relative: the place steered for moves by the finger's movement and never jumps to the finger, so
// a drag that begins anywhere steers alike. One width of the wrapper moves it from one wall to the other
const acrossPerWidth = 2
// The share of the wrapper's height a finger moves up or down to ask for the whole of the pace
const paceReach = 0.25
// How fast a held key moves the place steered for, in the strip's half widths a second: wall to wall in under a
// second, as a quick drag is
const keyRate = 2.4
// How fast the pace falls back to nothing once let go, in the whole of the pace a second
const paceFall = 4

const clamp = (value: number): number => (value < -1 ? -1 : value > 1 ? 1 : value)

// The keys, by the key each event names: steering left and right, and the pace up and down. Letters are named
// by their code, so that a layout other than the one they are printed for steers with the same fingers
const leftKeys = new Set(['ArrowLeft', 'KeyA'])
const rightKeys = new Set(['ArrowRight', 'KeyD'])
const upKeys = new Set(['ArrowUp', 'KeyW'])
const downKeys = new Set(['ArrowDown', 'KeyS'])

export function createSteer(): Steer {
  const intent: Intent = { steer: 0, pace: 0 }
  // The keys held, as numbers so that they are written without making anything: left, right, up and down. And
  // the finger that steers, where one does, with where it last stood across and where it pressed down
  const held = new Uint8Array(4)
  const finger = new Float64Array(5)
  const at = { id: 0, lastX: 1, startY: 2, width: 3, height: 4 } as const
  finger[at.id] = -1
  let steered = false

  const press = (code: string, down: boolean): boolean => {
    const value = down ? 1 : 0
    if (leftKeys.has(code)) held[0] = value
    else if (rightKeys.has(code)) held[1] = value
    else if (upKeys.has(code)) held[2] = value
    else if (downKeys.has(code)) held[3] = value
    else return false
    if (down) steered = true
    return true
  }

  return {
    intent,
    get steered() {
      return steered
    },
    attach(wrapper) {
      const down = (event: PointerEvent): void => {
        // One finger steers: a second one laid down while the first is still down is passed over
        if (finger[at.id] >= 0 || (event.pointerType === 'mouse' && event.button !== 0)) return
        finger[at.id] = event.pointerId
        finger[at.lastX] = event.clientX
        finger[at.startY] = event.clientY
        finger[at.width] = Math.max(1, wrapper.clientWidth)
        finger[at.height] = Math.max(1, wrapper.clientHeight)
        wrapper.setPointerCapture(event.pointerId)
        steered = true
      }
      const move = (event: PointerEvent): void => {
        if (event.pointerId !== finger[at.id]) return
        intent.steer = clamp(intent.steer + (acrossPerWidth * (event.clientX - finger[at.lastX])) / finger[at.width])
        finger[at.lastX] = event.clientX
        intent.pace = clamp((finger[at.startY] - event.clientY) / (paceReach * finger[at.height]))
      }
      const up = (event: PointerEvent): void => {
        if (event.pointerId !== finger[at.id]) return
        finger[at.id] = -1
        if (wrapper.hasPointerCapture(event.pointerId)) wrapper.releasePointerCapture(event.pointerId)
      }
      // A press with a modifier held is passed over, but a key let go is always heard, so that none stays held
      const key = (event: KeyboardEvent): void => {
        const pressing = event.type === 'keydown'
        if (pressing && (event.repeat || event.altKey || event.ctrlKey || event.metaKey)) return
        if (press(event.code, pressing)) event.preventDefault()
      }
      // A key let go while the page was not looking is let go here too
      const blur = (): void => void held.fill(0)

      wrapper.addEventListener('pointerdown', down)
      wrapper.addEventListener('pointermove', move)
      wrapper.addEventListener('pointerup', up)
      wrapper.addEventListener('pointercancel', up)
      wrapper.addEventListener('lostpointercapture', up)
      window.addEventListener('keydown', key)
      window.addEventListener('keyup', key)
      window.addEventListener('blur', blur)
      return () => {
        wrapper.removeEventListener('pointerdown', down)
        wrapper.removeEventListener('pointermove', move)
        wrapper.removeEventListener('pointerup', up)
        wrapper.removeEventListener('pointercancel', up)
        wrapper.removeEventListener('lostpointercapture', up)
        window.removeEventListener('keydown', key)
        window.removeEventListener('keyup', key)
        window.removeEventListener('blur', blur)
        finger[at.id] = -1
        held.fill(0)
      }
    },
    update(seconds) {
      if (seconds <= 0) return
      const across = held[1] - held[0]
      if (across !== 0) intent.steer = clamp(intent.steer + across * keyRate * seconds)
      const asked = held[2] - held[3]
      if (asked !== 0) intent.pace = asked
      else if (finger[at.id] < 0 && intent.pace !== 0) {
        // Let go: back to nothing, at a steady rate, from either side
        const fall = paceFall * seconds
        intent.pace = intent.pace > 0 ? Math.max(0, intent.pace - fall) : Math.min(0, intent.pace + fall)
      }
    },
    reset() {
      intent.steer = 0
      intent.pace = 0
    },
  }
}
