import type { GateKind } from './gate.ts'

// A gate that adds to the count: the small, sure gain
export const add: GateKind<{ readonly by: number }> = {
  built: true,
  tuning: {},
  apply: (count, spec) => count + spec.by,
  label: (spec) => `+${spec.by}`,
  validate: (spec) => (Number.isInteger(spec.by) && spec.by >= 1 ? [] : [`A gate that adds gives ${spec.by}, which is no whole number from 1.`]),
}
