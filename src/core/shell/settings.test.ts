import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultSettings, readSettings, stillMotion, writeSettings } from './settings.ts'
import type { Settings } from './settings.ts'
import type { Slot } from './storage.ts'

// A slot of the test's own, holding a text or nothing; and one that refuses
function holding(text: string | null): Slot & { text: string | null } {
  return {
    text,
    read() {
      return this.text
    },
    write(value) {
      this.text = value
      return true
    },
    remove() {
      this.text = null
      return true
    },
  }
}
const refusing: Slot = { read: () => null, write: () => false, remove: () => false }

await test('nothing saved reads as the defaults', () => {
  assert.deepEqual(readSettings(holding(null)), { version: 1, sound: true, haptics: true, quality: 'auto', reduceMotion: 'system' })
  assert.deepEqual(readSettings(refusing), defaultSettings)
  assert.ok(Object.isFrozen(defaultSettings))
  // What is read is a copy, free to change
  const read = readSettings(holding(null))
  read.sound = false
  assert.equal(defaultSettings.sound, true)
})

await test('what is written reads back the same', () => {
  const slot = holding(null)
  const settings: Settings = { version: 1, sound: false, haptics: false, quality: 'phone', reduceMotion: true }
  assert.equal(writeSettings(slot, settings), true)
  assert.deepEqual(readSettings(slot), settings)
  for (const quality of ['auto', 'phone', 'mid', 'full'] as const) {
    for (const reduceMotion of [true, false, 'system'] as const) {
      writeSettings(slot, { ...settings, quality, reduceMotion })
      assert.deepEqual(readSettings(slot), { ...settings, quality, reduceMotion })
    }
  }
  assert.equal(writeSettings(refusing, settings), false)
})

await test('what is missing or malformed takes its default, and the rest is kept', () => {
  const read = (saved: unknown): Settings => readSettings(holding(JSON.stringify(saved)))
  assert.deepEqual(read({ version: 1, sound: false }), { ...defaultSettings, sound: false })
  assert.deepEqual(read({ version: 1, sound: 'no', haptics: 0, quality: 'ultra', reduceMotion: 'sometimes' }), defaultSettings)
  assert.deepEqual(read({ version: 1, haptics: false, quality: 'mid', extra: true }), { ...defaultSettings, haptics: false, quality: 'mid' })
  // Settings of another version, and text that is not settings at all, are taken as nothing saved
  assert.deepEqual(read({ version: 2, sound: false }), defaultSettings)
  assert.deepEqual(read({ sound: false }), defaultSettings)
  assert.deepEqual(read([1, 2]), defaultSettings)
  assert.deepEqual(read(null), defaultSettings)
  assert.deepEqual(readSettings(holding('{ not json')), defaultSettings)
  assert.deepEqual(readSettings(holding('')), defaultSettings)
})

await test('motion is stilled by the flag first, then the setting, then the system', () => {
  const following = { ...defaultSettings, reduceMotion: 'system' as const }
  const still = { ...defaultSettings, reduceMotion: true }
  const moving = { ...defaultSettings, reduceMotion: false }
  assert.equal(stillMotion(following, null, true), true)
  assert.equal(stillMotion(following, null, false), false)
  assert.equal(stillMotion(still, null, false), true)
  assert.equal(stillMotion(moving, null, true), false)
  assert.equal(stillMotion(moving, 'reduce', false), true)
  assert.equal(stillMotion(still, 'full', true), false)
})
