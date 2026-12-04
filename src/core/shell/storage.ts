// Everything saved is kept under keys that start with the site's prefix: what every game on the site shares
// under the prefix alone, and a game's own under the prefix and the game's id. It is read and written at an
// event, never in a frame, and a browser that refuses to keep anything costs the player nothing but the keeping

// The part of the browser's storage that is used, so that a test hands one of its own
export interface Area {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

// One key. A read that fails gives null, and a write or a removal says whether it was kept
export interface Slot {
  read(): string | null
  write(value: string): boolean
  remove(): boolean
}

export interface GameStorage {
  // What every game on the site shares, by name
  shared(name: string): Slot
  // The game's own, by name
  own(name: string): Slot
}

// One key of an area. A browser may refuse at any call, as one that is full or keeps nothing for a private
// window does, by throwing: that is taken as nothing read, or nothing kept
function slotOf(area: Area | null, key: string): Slot {
  return {
    read() {
      if (!area) return null
      try {
        return area.getItem(key)
      } catch {
        return null
      }
    },
    write(value) {
      if (!area) return false
      try {
        area.setItem(key, value)
        return true
      } catch {
        return false
      }
    },
    remove() {
      if (!area) return false
      try {
        area.removeItem(key)
        return true
      } catch {
        return false
      }
    },
  }
}

// The storage of one game on a site. With no area nothing is kept, and nothing fails
export const createStorage: (area: Area | null, site: string, game: string) => GameStorage = (area, site, game) => ({
  shared: (name) => slotOf(area, `${site}:${name}`),
  own: (name) => slotOf(area, `${site}:${game}:${name}`),
})
