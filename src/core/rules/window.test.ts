import assert from 'node:assert/strict'
import test from 'node:test'
import { isOpen, windowFaults } from './window.ts'

await test('a window is open from its start up to, and not at, its end', () => {
  const span = { from: 2, to: 5 }
  assert.equal(isOpen(span, 1.99), false)
  assert.equal(isOpen(span, 2), true)
  assert.equal(isOpen(span, 4.99), true)
  assert.equal(isOpen(span, 5), false)
  assert.equal(isOpen(span, 60), false)
})

await test("a window's faults are said in words, by whatever holds it", () => {
  assert.deepEqual(windowFaults({ from: 0, to: 5 }, 'Wall 0'), [])
  assert.deepEqual(windowFaults({ from: -1, to: 5 }, 'Wall 0'), ['Wall 0 has a window that opens before the level starts, at -1.'])
  assert.deepEqual(windowFaults({ from: 5, to: 5 }, 'Hazard 2'), ['Hazard 2 has a window that shuts at 5, no later than it opens.'])
})
