import type { GateKind } from './gate.ts'

// A gate that multiplies the count: worth more the more there is to multiply. A count is whole, so what a
// factor with a fraction would leave over is dropped
export const multiply: GateKind<{ readonly by: number }> = {
  built: true,
  tuning: {},
  apply: (count, spec) => Math.floor(count * spec.by),
  label: (spec) => `×${spec.by}`,
  validate: (spec) => (spec.by > 1 ? [] : [`A gate that multiplies does so by ${spec.by}, which is not above 1.`]),
}
