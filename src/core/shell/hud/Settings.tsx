import { useMemo } from 'react'
import { useStore } from 'zustand'
import type { Host } from '../host.ts'
import type { Settings as Held } from '../settings.ts'
import { createWords } from '../words.ts'
import './hud.css'

// The settings every game on the site shares: sound, haptics, quality and Reduce motion. Each change is laid
// over what is held and saved at once, by the level's actions. Drawn by the pause screen, and by the title once
// there is one
const qualities: readonly Held['quality'][] = ['auto', 'phone', 'mid', 'full']
const motions = ['system', 'on', 'off'] as const

const motionOf = (held: Held['reduceMotion']): (typeof motions)[number] => (held === 'system' ? 'system' : held ? 'on' : 'off')

export function Settings({ host }: { host: Host }) {
  const settings = useStore(host.store, (state) => state.settings)
  const words = useMemo(() => createWords(host.game.words), [host])
  const change = (changed: Partial<Held>): void => host.actions.change(changed)

  return (
    <fieldset className="settings">
      <legend>{words('settings', 'Settings')}</legend>
      <label>
        <input type="checkbox" name="sound" checked={settings.sound} onChange={(event) => change({ sound: event.currentTarget.checked })} />
        {words('sound', 'Sound')}
      </label>
      <label>
        <input type="checkbox" name="haptics" checked={settings.haptics} onChange={(event) => change({ haptics: event.currentTarget.checked })} />
        {words('haptics', 'Haptics')}
      </label>
      <label>
        {words('quality', 'Quality')}
        <select
          name="quality"
          value={settings.quality}
          onChange={(event) => {
            const chosen = qualities.find((one) => one === event.currentTarget.value)
            if (chosen) change({ quality: chosen })
          }}
        >
          {qualities.map((one) => (
            <option key={one} value={one}>
              {words(`quality.${one}`, one === 'auto' ? 'Auto' : one === 'phone' ? 'Phone' : one === 'mid' ? 'Mid' : 'Full')}
            </option>
          ))}
        </select>
      </label>
      <label>
        {words('reduceMotion', 'Reduce motion')}
        <select
          name="reduceMotion"
          value={motionOf(settings.reduceMotion)}
          onChange={(event) => {
            const chosen = event.currentTarget.value
            change({ reduceMotion: chosen === 'system' ? 'system' : chosen === 'on' })
          }}
        >
          {motions.map((one) => (
            <option key={one} value={one}>
              {words(`reduceMotion.${one}`, one === 'system' ? 'As the system' : one === 'on' ? 'On' : 'Off')}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  )
}
