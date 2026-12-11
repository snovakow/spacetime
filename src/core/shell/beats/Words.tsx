import type { WordsView } from '../../game/beats/words.ts'
import type { BeatView } from '../registry.tsx'
import { createWords } from '../words.ts'

// A line of the game's own words, by its key. The core has no line of its own to show in its place, so where the
// game gives none under the key nothing is shown. Its key is its beat's own data, so it is read as the view is
// drawn, and the line stands for as long as its step does
export const Words: BeatView = ({ host, play, beat }) => {
  const one = play.steps[play.step]?.beats[beat]
  const key: WordsView | null = one?.kind === 'words' ? one.key : null
  const line = key === null ? '' : createWords(host.game.words)(key, '')
  return <p className="beat-words">{line}</p>
}
