import type { BeatKind } from './beat.ts'

// The change of gear: the ladder of clocks is shown, and its focus climbs from one clock to another through every
// power of ten between at one steady rate. As the focus climbs, a hand that stood still begins to turn, and a
// turning one becomes a solid ring. It is drawn on the page alone: the picture is left to the beats beside it
export interface RegearSpec {
  // Clocks in seconds, each what a second of play stands for. A journey's passage leaves them out, and they are
  // filled from the two levels' places
  readonly from?: number
  readonly to?: number
}

// What its view draws: the ladder's focus, as a power of ten of a second
export type RegearView = number

function between(spec: RegearSpec): number {
  const { from, to } = spec
  return from !== undefined && to !== undefined && from > 0 && to > 0 ? Math.log10(to / from) : 0
}

export const regear: BeatKind<RegearSpec, RegearView> = {
  built: true,
  tuning: {},
  powers: (spec) => Math.abs(between(spec)),
  write: (spec, u) => (spec.from !== undefined && spec.from > 0 ? Math.log10(spec.from) : 0) + u * between(spec),
}
