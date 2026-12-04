import type { GateKind } from './gate.ts'

// A gate that takes from the count, and leaves none where it would take more than there is
export const subtract: GateKind<{ readonly by: number }> = {
  built: true,
  tuning: {},
  apply: (count, spec) => Math.max(0, count - spec.by),
  label: (spec) => `−${spec.by}`,
  validate: (spec) => (Number.isInteger(spec.by) && spec.by >= 1 ? [] : [`A gate that subtracts takes ${spec.by}, which is no whole number from 1.`]),
}
