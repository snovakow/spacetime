// A browser lets a page start sound only from a press, so the audio context is made in the first one, wherever
// on the page it falls, and resumed in each press after while the browser still holds it back. An iPhone plays
// it with its switch on silent once the page says its sound is to be played back, as a game's is. A context is
// suspended while the page is hidden, and resumed as it is shown again

// The events by which a browser counts a press: a touch counts as it ends, a mouse as it goes down, a key as it is
// struck
const presses = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const

// Listens for the first press, makes the context in it and hands it over, and gives the way to stop, which closes
// the context
export function unlockSound(made: (context: AudioContext) => void): () => void {
  let context: AudioContext | null = null
  let listening = true

  const stopListening = (): void => {
    if (!listening) return
    listening = false
    for (const press of presses) window.removeEventListener(press, pressed, true)
  }

  function pressed(): void {
    if (!context) {
      try {
        context = new AudioContext({ latencyHint: 'interactive' })
      } catch (error) {
        console.warn('Sound could not be started:', error)
        stopListening()
        return
      }
      if ('audioSession' in navigator) {
        const session: unknown = navigator.audioSession
        if (typeof session === 'object' && session !== null && 'type' in session) session.type = 'playback'
      }
      made(context)
    }
    if (context.state === 'running') stopListening()
    else if (document.visibilityState === 'visible') void context.resume().then(() => context?.state === 'running' && stopListening(), () => {})
  }

  const shown = (): void => {
    if (!context || context.state === 'closed') return
    if (document.visibilityState === 'hidden') void context.suspend().catch(() => {})
    else void context.resume().catch(() => {})
  }

  for (const press of presses) window.addEventListener(press, pressed, true)
  document.addEventListener('visibilitychange', shown)
  return () => {
    stopListening()
    document.removeEventListener('visibilitychange', shown)
    void context?.close().catch(() => {})
    context = null
  }
}
