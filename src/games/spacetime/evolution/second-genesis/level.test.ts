import assert from 'node:assert/strict'
import test from 'node:test'
import { isBuilt, validateLevel } from '../../../../core/index.ts'
import { level } from './level.ts'

await test("the level's id is its folder's name, and it has nothing to play yet", () => {
  assert.equal(level.id, import.meta.dirname.split(/[\\/]/).at(-1))
  assert.equal(level.name, 'Second Genesis')
  assert.equal(isBuilt(level), false)
  assert.deepEqual(validateLevel(level), [])
})

await test('it is placed on all three axes, by a size, a date and a clock', () => {
  assert.deepEqual(Object.keys(level.place ?? {}).sort(), ['clock', 'date', 'size'])
  for (const value of Object.values(level.place ?? {})) assert.ok(Number.isFinite(value))
  assert.ok((level.place?.size ?? 0) > 0 && (level.place?.clock ?? 0) > 0)
})
