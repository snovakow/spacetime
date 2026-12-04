// The page's own words: the game's word under a key where its manifest gives one, and the core's own where it
// does not, so that a game names its things in its own words and a page with no words of its own still reads
export const createWords: (words: Readonly<Record<string, string>> | undefined) => (key: string, own: string) => string = (words) => (key, own) =>
  words && Object.hasOwn(words, key) ? words[key] : own
