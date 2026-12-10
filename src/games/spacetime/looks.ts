// The game's looks, a loader under each key its levels name a look by, each loading its look's file only when
// the look is first needed. A level that names none is drawn plain
export const looks = {
  greenwood: () => import('./space/greenwood/look/look.ts'),
}
