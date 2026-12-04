import type { GateKind } from './gate.ts'

// A gate that divides the count, rounding down: a lone unit that takes one is gone
export const divide: GateKind<{ readonly by: number }> = {
  built: true,
  tuning: {},
  apply: (count, spec) => Math.floor(count / spec.by),
  label: (spec) => `÷${spec.by}`,
  validate: (spec) => (spec.by > 1 ? [] : [`A gate that divides does so by ${spec.by}, which is not above 1.`]),
}
