// The game's looks, a loader under each key its levels name a look by, each loading its look's file only when
// the look is first needed. A level that names none is drawn plain
export const looks = {
  shells: () => import('./space/shells/look/look.ts'),
  splinter: () => import('./space/splinter/look/look.ts'),
  greenwood: () => import('./space/greenwood/look/look.ts'),
  'the-belt': () => import('./space/the-belt/look/look.ts'),
  'first-light': () => import('./evolution/first-light/look/look.ts'),
  'rna-world': () => import('./evolution/rna-world/look/look.ts'),
  firekeepers: () => import('./evolution/firekeepers/look/look.ts'),
  'second-genesis': () => import('./evolution/second-genesis/look/look.ts'),
  laser: () => import('./time/laser/look/look.ts'),
  lightning: () => import('./time/lightning/look/look.ts'),
  seasons: () => import('./time/seasons/look/look.ts'),
  eon: () => import('./time/eon/look/look.ts'),
}
