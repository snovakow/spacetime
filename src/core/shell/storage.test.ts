import assert from 'node:assert/strict'
import test from 'node:test'
import type { Area } from './storage.ts'
import { createStorage } from './storage.ts'

// An area of the test's own, which keeps what it is handed
function keeping(): Area & { readonly kept: Map<string, string> } {
  const kept = new Map<string, string>()
  return {
    kept,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  }
}

// An area that refuses everything, as a browser that keeps nothing does
const refusing: Area = {
  getItem() {
    throw new Error('The browser keeps nothing')
  },
  setItem() {
    throw new Error('The browser keeps nothing')
  },
  removeItem() {
    throw new Error('The browser keeps nothing')
  },
}

await test("keys start with the site's prefix: what the site shares under it alone, a game's own under the game's id too", () => {
  const area = keeping()
  const storage = createStorage(area, 'site', 'orchard')
  assert.equal(storage.shared('settings').write('a'), true)
  assert.equal(storage.own('progress').write('b'), true)
  assert.deepEqual([...area.kept.entries()].sort(([a], [b]) => a.localeCompare(b)), [
    ['site:orchard:progress', 'b'],
    ['site:settings', 'a'],
  ])
  assert.equal(storage.shared('settings').read(), 'a')
  assert.equal(storage.own('progress').read(), 'b')
  assert.equal(storage.own('settings').read(), null, "a game's own key is not the site's")
  assert.equal(storage.own('progress').remove(), true)
  assert.equal(storage.own('progress').read(), null)
})

await test('two games on one site keep their own apart, and share what the site shares', () => {
  const area = keeping()
  createStorage(area, 'site', 'orchard').own('progress').write('one')
  createStorage(area, 'site', 'harbour').own('progress').write('two')
  assert.equal(createStorage(area, 'site', 'orchard').own('progress').read(), 'one')
  createStorage(area, 'site', 'orchard').shared('settings').write('both')
  assert.equal(createStorage(area, 'site', 'harbour').shared('settings').read(), 'both')
})

await test('a storage that refuses costs nothing but the keeping: reads give nothing, writes say they were not kept, nothing throws', () => {
  const storage = createStorage(refusing, 'site', 'orchard')
  for (const slot of [storage.shared('settings'), storage.own('progress')]) {
    assert.equal(slot.read(), null)
    assert.equal(slot.write('anything'), false)
    assert.equal(slot.remove(), false)
  }
})

await test('with no area at all nothing is kept, and nothing fails', () => {
  const storage = createStorage(null, 'site', 'orchard')
  assert.equal(storage.shared('settings').read(), null)
  assert.equal(storage.shared('settings').write('anything'), false)
  assert.equal(storage.own('progress').remove(), false)
})
