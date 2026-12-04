import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import test from 'node:test'

// The core's boundaries, held as rules over every import under src. A file's path says which layer it belongs
// to, and each layer may import only what its row allows, packages included. The test reads the files as text
// and loads none of them. For every rule it can check it carries planted cases: small trees written out as
// text, each naming the rules that must report it, and it fails unless exactly those do

const rules = [
  '',
  'Every .ts and .tsx file under src belongs to one row of the layers by its path, and a test to the row of tests besides',
  'A definition: import … from, a bare import, export … from and import() all count as imports, and a statement that begins import type or export type is type-only, held to every rule but 27',
  'A relative import names its file with .ts, .tsx or .css and stays inside src, and there is no alias; any other specifier is a package',
  'core/rules imports only core/rules, and no package',
  'core/scale imports only core/scale, and no package',
  'core/game imports only core/game, core/rules and core/scale, and no package',
  'core/canvas imports only core/canvas, and no package',
  'core/audio imports only core/audio and core/rules, and no package',
  'core/input imports only core/input and core/rules, and no package',
  "core/render imports only core/render, core/rules, core/scale, core/game and core/canvas, and of packages only three's four paths",
  'core/shell imports any layer of the core, and of packages only react, react-dom/client, @react-three/fiber, zustand and zustand/vanilla, with leva and @react-three/drei under core/shell/debug alone',
  'A .tsx file exists only under core/shell; a .ts file there imports no .tsx and no package but zustand/vanilla; a .css file is imported only from core/shell',
  'Nothing under core imports a game, a page or one of the three entries',
  'No file under core holds the id of a game as a whole word, in any letter case',
  "A file outside core reaches it only through an entry: a game's data through index.ts, a look through kit.ts or index.ts, a page through page.ts",
  'core/index.ts holds only export … from lines, each from core/rules, core/scale or core/game, and nothing it reaches is a .tsx, a package, a fixture or a file of another layer',
  'core/kit.ts holds only export … from lines, each from what looks build with',
  'core/page.ts holds only the one line that exports mount',
  'No game imports another',
  "A file under a journey's folder imports nothing of its game outside that folder",
  "A file under a level's folder imports nothing of its game outside that folder",
  "A game's data imports only core/index.ts and data of its own game, no package, and no file under a look folder",
  "A file under a look folder imports only core/kit.ts, core/index.ts, files of its own level's folder, and of packages only three's four paths",
  "A game's looks.ts has no static import, and each import() in it names a look of its own game; the only other import() are in core/shell, naming its debug folder, the game layer's fixture or the proof look",
  "A page's script imports only core/page.ts, site.ts, and the game.ts and looks.ts of exactly one game; site.ts imports nothing; nothing imports a page's script; nothing but a page imports a game's looks.ts",
  "A kind's file, one that a registry's table names, is imported only by that registry, by its own test and, for its types alone, by the view of the same kind in core/shell",
  "From a kind's file, following value imports alone, its own registry is never reached; nor, from a phase's file, the step's list or the tuning",
  'A fixture.ts is imported only by tests, by another fixture.ts, and by core/shell/host.ts inside import()',
  'A test imports of Node only node:test and node:assert/strict, and this test node:fs, node:path and node:url besides; nothing imports a test, this test imports no file, and no test is a .tsx',
  'From a test, following every import, nothing reached is a .tsx, a .css, a package or a file that writes import()',
  "Outside tests, core/rules, core/scale and core/game use none of the browser's words or the clock's",
  "The word import, or the word from before a quote, is one of rule 2's forms wherever it stands outside comments, strings and template text",
  'This test holds a planted case for every rule it can check, each reported by exactly the rules it names',
  'Reported, not failed: every file not built yet. What fails: a file that a registry of kinds names holds = stub if and only if it begins with the line that says it is not built',
  "Held beside this test, in each game's own tests: a game's folder is its manifest's id, and a level's folder its level's id",
  'Held by no file: the searches for the names the repository never carries',
  'location and URLSearchParams are named only in core/shell/flags.ts',
]

// The rules a planted case can break: every rule but the definition, this one about the cases themselves and the
// two held elsewhere, and of the report only the clause that fails
const checked = [1, ...Array.from({ length: 30 }, (_, place) => place + 3), 34, 37]

// The files the project began with, which have no place in the layers yet. Until they give way to the shell and
// its page they are held to no rule, and this list goes with them
const unplaced: ReadonlySet<string> = new Set(['App.tsx', 'main.tsx', 'renderer.ts', 'scene/Crowd.tsx', 'scene/Scene.tsx', 'scene/Track.tsx'])

const notBuilt = '// Not built yet.'

// ───── Reading a file ─────

interface Token {
  // A word is a name or a keyword, a mark one character of punctuation, a text the inside of a quoted string,
  // and anything else a value the rules never look into: a number, a template, a regular expression
  readonly kind: 'word' | 'mark' | 'text' | 'other'
  readonly text: string
}

interface Import {
  readonly form: 'from' | 'bare' | 'export' | 'dynamic'
  readonly typeOnly: boolean
  readonly specifier: string
  // The names it binds, or for an export the names it passes on
  readonly names: readonly string[]
  // Its first token and its last
  readonly first: number
  readonly last: number
}

interface Source {
  readonly path: string
  readonly text: string
  readonly tokens: readonly Token[]
  readonly imports: readonly Import[]
  // What looked like an import and could not be read as one
  readonly unread: readonly string[]
}

const wordStart = /[A-Za-z_$]/
const wordPart = /[A-Za-z0-9_$]/
const numberPart = /[0-9A-Za-z_.]/
const space = /\s/

// After one of these words a slash begins a regular expression; after any other word it divides
const beforeRegex = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await'])

// Where a regular expression that begins at a slash ends, or -1 where the slash divides or closes a tag
function regexEnd(text: string, at: number, before: Token | undefined): number {
  if (before) {
    if (before.kind === 'text' || before.kind === 'other') return -1
    if (before.kind === 'word' && !beforeRegex.has(before.text)) return -1
    if (before.kind === 'mark' && ')]}<'.includes(before.text)) return -1
  }
  let inClass = false
  for (let end = at + 1; end < text.length; end++) {
    const c = text[end]
    if (c === '\n') return -1
    if (c === '\\') end += 1
    else if (c === '[') inClass = true
    else if (c === ']') inClass = false
    else if (c === '/' && !inClass) {
      end += 1
      while (end < text.length && wordPart.test(text[end])) end += 1
      return end
    }
  }
  return -1
}

// Cuts a file into tokens, leaving out comments and the text of templates. It reads words, not grammar: enough
// to tell code from what is quoted, which is all the rules ask. A quote left open at the end of its line, as an
// apostrophe in the words of a .tsx is, is taken as a mark
function lex(text: string): Token[] {
  const tokens: Token[] = []
  // The depths of braces at which a template's text takes up again
  const templates: number[] = []
  let depth = 0
  let at = 0

  // Reads a template's text, from just inside it or just past the } that ends one of its ${ }, up to its end or
  // its next ${
  const template = (): void => {
    while (at < text.length) {
      const c = text[at]
      if (c === '\\') at += 2
      else if (c === '`') {
        at += 1
        return
      } else if (c === '$' && text[at + 1] === '{') {
        at += 2
        templates.push(depth)
        depth += 1
        return
      } else at += 1
    }
  }

  while (at < text.length) {
    const c = text[at]
    const next = text[at + 1]
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', at)
      at = end < 0 ? text.length : end
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', at + 2)
      at = end < 0 ? text.length : end + 2
    } else if (c === "'" || c === '"') {
      let end = at + 1
      while (end < text.length && text[end] !== c && text[end] !== '\n') end += text[end] === '\\' ? 2 : 1
      if (text[end] === c) {
        tokens.push({ kind: 'text', text: text.slice(at + 1, end) })
        at = end + 1
      } else {
        tokens.push({ kind: 'mark', text: c })
        at += 1
      }
    } else if (c === '`') {
      tokens.push({ kind: 'other', text: c })
      at += 1
      template()
    } else if (c === '}' && templates.length > 0 && templates[templates.length - 1] === depth - 1) {
      templates.pop()
      depth -= 1
      at += 1
      template()
    } else if (c === '/') {
      const end = regexEnd(text, at, tokens[tokens.length - 1])
      tokens.push(end < 0 ? { kind: 'mark', text: c } : { kind: 'other', text: c })
      at = end < 0 ? at + 1 : end
    } else if (wordStart.test(c)) {
      let end = at + 1
      while (end < text.length && wordPart.test(text[end])) end += 1
      tokens.push({ kind: 'word', text: text.slice(at, end) })
      at = end
    } else if (c >= '0' && c <= '9') {
      let end = at + 1
      while (end < text.length && numberPart.test(text[end])) end += 1
      tokens.push({ kind: 'other', text: text.slice(at, end) })
      at = end
    } else if (space.test(c)) {
      at += 1
    } else {
      if (c === '{') depth += 1
      if (c === '}') depth -= 1
      tokens.push({ kind: 'mark', text: c })
      at += 1
    }
  }
  return tokens
}

// The names a clause of an import binds: the last word of each of its items, so b of a as b, and A of type A
function bound(clause: readonly Token[]): string[] {
  const names: string[] = []
  let last = ''
  for (const token of clause) {
    if (token.kind === 'word') last = token.text
    else {
      if (last !== '') names.push(last)
      last = ''
    }
  }
  if (last !== '') names.push(last)
  return names
}

// Reads a file's imports, in every form of rule 2, and notes whatever looked like an import and was not read
function read(path: string, text: string): Source {
  const tokens = lex(text)
  const imports: Import[] = []
  const taken = new Set<number>()
  const word = (at: number, is?: string): boolean => tokens[at]?.kind === 'word' && (is === undefined || tokens[at].text === is)
  const mark = (at: number, is: string): boolean => tokens[at]?.kind === 'mark' && tokens[at].text === is
  const quoted = (at: number): boolean => tokens[at]?.kind === 'text'
  const inClause = (at: number): boolean => word(at) || mark(at, '{') || mark(at, '}') || mark(at, ',') || mark(at, '*')

  for (let at = 0; at < tokens.length; at++) {
    if (word(at, 'import')) {
      if (mark(at + 1, '.') && word(at + 2, 'meta')) {
        // import.meta is read, and held to no rule
        taken.add(at)
      } else if (mark(at + 1, '(')) {
        if (quoted(at + 2) && mark(at + 3, ')')) {
          imports.push({ form: 'dynamic', typeOnly: false, specifier: tokens[at + 2].text, names: [], first: at, last: at + 3 })
          taken.add(at)
        }
      } else if (quoted(at + 1)) {
        imports.push({ form: 'bare', typeOnly: false, specifier: tokens[at + 1].text, names: [], first: at, last: at + 1 })
        taken.add(at)
      } else {
        let end = at + 1
        while (inClause(end) && !(word(end, 'from') && quoted(end + 1))) end += 1
        if (end > at + 1 && word(end, 'from') && quoted(end + 1)) {
          // import type from '…' binds a default named type, and is no type-only import
          const typeOnly = word(at + 1, 'type') && end > at + 2
          imports.push({ form: 'from', typeOnly, specifier: tokens[end + 1].text, names: bound(tokens.slice(typeOnly ? at + 2 : at + 1, end)), first: at, last: end + 1 })
          taken.add(at)
          taken.add(end)
        }
      }
    } else if (word(at, 'export')) {
      const typeOnly = word(at + 1, 'type') && (mark(at + 2, '{') || mark(at + 2, '*'))
      let end = typeOnly ? at + 2 : at + 1
      let names: string[] | null = null
      if (mark(end, '*')) {
        end += word(end + 1, 'as') ? 3 : 1
        names = ['*']
      } else if (mark(end, '{')) {
        const open = end
        while (end < tokens.length && !mark(end, '}')) end += 1
        names = bound(tokens.slice(open + 1, end))
        end += 1
      }
      if (names && word(end, 'from') && quoted(end + 1)) {
        imports.push({ form: 'export', typeOnly, specifier: tokens[end + 1].text, names, first: at, last: end + 1 })
        taken.add(end)
      }
    }
  }

  const unread: string[] = []
  tokens.forEach((token, at) => {
    if (token.kind !== 'word' || taken.has(at)) return
    if (token.text === 'import') unread.push('the word import, where no import could be read')
    if (token.text === 'from' && quoted(at + 1)) unread.push(`the word from before '${tokens[at + 1].text}', where no import could be read`)
  })
  return { path, text, tokens, imports, unread }
}

// ───── Where a file belongs, and where an import leads ─────

const layers = ['rules', 'scale', 'game', 'canvas', 'audio', 'input', 'render', 'shell'] as const
type Layer = (typeof layers)[number]
type Row = Layer | 'entry' | 'data' | 'look' | 'loaders' | 'page' | 'boundaries'

const entries = ['core/index.ts', 'core/kit.ts', 'core/page.ts']
const registries = ['core/rules/registry.ts', 'core/game/registry.ts', 'core/render/registry.ts', 'core/audio/registry.ts', 'core/shell/registry.tsx']
const shellRegistry = 'core/shell/registry.tsx'
const self = 'core/boundaries.test.ts'

const isLayer = (name: string): name is Layer => layers.some((layer) => layer === name)
const isTest = (path: string): boolean => path.endsWith('.test.ts')
const isCode = (path: string): boolean => path.endsWith('.ts') || path.endsWith('.tsx')
const under = (path: string, folder: string): boolean => path.startsWith(`${folder}/`)
const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

// The row of the layers a file belongs to by its path, or none
function rowOf(path: string): Row | null {
  const parts = path.split('/')
  if (parts[0] === 'core') {
    if (parts.length === 2) return path === self ? 'boundaries' : entries.includes(path) ? 'entry' : null
    return isLayer(parts[1]) ? parts[1] : null
  }
  if (parts[0] === 'games' && parts.length >= 3) {
    if (parts.length === 3 && parts[2] === 'looks.ts') return 'loaders'
    return parts.slice(2, -1).includes('look') ? 'look' : 'data'
  }
  if (parts[0] === 'pages' && parts.length === 2) return 'page'
  return null
}

// The game a file belongs to, and the folder of its journey and of its level where it stands in one
const gameOf = (path: string): string | null => (under(path, 'games') && path.split('/').length >= 3 ? path.split('/')[1] : null)
const folderAt = (path: string, depth: number): string | null => (under(path, 'games') && path.split('/').length > depth ? path.split('/').slice(0, depth).join('/') : null)

type Target = { readonly is: 'file'; readonly path: string } | { readonly is: 'package'; readonly name: string } | { readonly is: 'fault'; readonly says: string }

const alias = /^(@\/|~\/|\/|#|src\/)/
const extension = /\.(ts|tsx|css)$/

// Where an import leads: a file under src, a package, or nowhere rule 3 allows
function resolve(path: string, specifier: string): Target {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const parts = path.split('/').slice(0, -1)
    for (const part of specifier.split('/')) {
      if (part === '.') continue
      if (part !== '..') parts.push(part)
      else if (parts.length === 0) return { is: 'fault', says: `${specifier} leaves src` }
      else parts.pop()
    }
    if (!extension.test(specifier)) return { is: 'fault', says: `${specifier} does not name its file with .ts, .tsx or .css` }
    return { is: 'file', path: parts.join('/') }
  }
  if (specifier === '.' || specifier === '..' || alias.test(specifier)) return { is: 'fault', says: `${specifier} is an alias, or no path from its own folder` }
  return { is: 'package', name: specifier }
}

const isThree = (name: string): boolean => name === 'three' || name === 'three/webgpu' || name === 'three/tsl' || name.startsWith('three/addons/')

const held: Record<Layer, { readonly rule: number; readonly may: readonly Layer[]; readonly packages: readonly string[] }> = {
  rules: { rule: 4, may: ['rules'], packages: [] },
  scale: { rule: 5, may: ['scale'], packages: [] },
  game: { rule: 6, may: ['game', 'rules', 'scale'], packages: [] },
  canvas: { rule: 7, may: ['canvas'], packages: [] },
  audio: { rule: 8, may: ['audio', 'rules'], packages: [] },
  input: { rule: 9, may: ['input', 'rules'], packages: [] },
  render: { rule: 10, may: ['render', 'rules', 'scale', 'game', 'canvas'], packages: [] },
  shell: { rule: 11, may: layers, packages: ['react', 'react-dom/client', '@react-three/fiber', 'zustand', 'zustand/vanilla'] },
}

const nodeForTests = ['node:test', 'node:assert/strict']
const nodeForSelf = [...nodeForTests, 'node:fs', 'node:path', 'node:url']
const pure: readonly (Row | null)[] = ['rules', 'scale', 'game']
const browserWords = new Set(['window', 'document', 'navigator', 'localStorage', 'performance', 'requestAnimationFrame', 'setTimeout', 'setInterval', 'Date'])
const flagWords = new Set(['location', 'URLSearchParams'])

// ───── The rules ─────

interface Finding {
  readonly rule: number
  readonly file: string
  readonly says: string
}

// Every breach of the rules in a tree of files, each path from src. The files named as unplaced are passed over
function inspect(tree: ReadonlyMap<string, string>, passed: ReadonlySet<string>): Finding[] {
  const found: Finding[] = []
  const say = (rule: number, file: string, says: string): void => void found.push({ rule, file, says })
  const sources = new Map<string, Source>()
  for (const [path, text] of tree) if (isCode(path) && !passed.has(path)) sources.set(path, read(path, text))

  // Every import with where it leads, once
  const leads = new Map<Import, Target>()
  for (const source of sources.values()) for (const one of source.imports) leads.set(one, resolve(source.path, one.specifier))
  const fileOf = (one: Import): string | null => {
    const target = leads.get(one)
    return target?.is === 'file' ? target.path : null
  }
  const packageOf = (one: Import, from: string): string | null => {
    const target = leads.get(one)
    if (target?.is !== 'package') return null
    // A test's own node: modules stand aside from every rule but 29
    return isTest(from) && target.name.startsWith('node:') ? null : target.name
  }

  // What a file reaches by its imports: files, packages, and whether any file on the way writes import()
  const reach = (start: string, follow: (one: Import) => boolean): { files: Set<string>; packages: Set<string>; dynamic: boolean } => {
    const files = new Set<string>([start])
    const packages = new Set<string>()
    let dynamic = false
    const queue = [start]
    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
      for (const one of sources.get(next)?.imports ?? []) {
        if (one.form === 'dynamic') dynamic = true
        if (!follow(one)) continue
        const file = fileOf(one)
        const name = packageOf(one, start)
        if (name !== null) packages.add(name)
        if (file !== null && !files.has(file)) {
          files.add(file)
          queue.push(file)
        }
      }
    }
    return { files, packages, dynamic }
  }

  // The kinds' files: each file that a registry's table names, with the ids it is named under
  const kindFiles = new Map<string, { readonly registry: string; readonly ids: Set<string> }>()
  const views = new Map<string, Set<string>>()
  for (const registry of registries) {
    const source = sources.get(registry)
    if (!source) continue
    const origin = new Map<string, string>()
    for (const one of source.imports) {
      const file = fileOf(one)
      if (file !== null && !one.typeOnly && one.form === 'from') for (const name of one.names) origin.set(name, file)
    }
    const { tokens } = source
    for (let at = 0; at + 4 < tokens.length; at++) {
      if (!(tokens[at].text === 'export' && tokens[at + 1].text === 'const' && tokens[at + 3].text === '=' && tokens[at + 4].text === '{')) continue
      // Each entry of the table is an id, alone or before a colon and the name it stands for
      for (let entry = at + 5; entry < tokens.length && tokens[entry].text !== '}'; entry++) {
        const id = tokens[entry].text
        if (tokens[entry + 1]?.text === ':') entry += 2
        const file = tokens[entry].kind === 'word' ? origin.get(tokens[entry].text) : undefined
        if (file !== undefined) {
          const kind = kindFiles.get(file) ?? { registry, ids: new Set<string>() }
          kind.ids.add(id)
          kindFiles.set(file, kind)
          if (registry === shellRegistry) views.set(file, kind.ids)
        }
        while (entry < tokens.length && tokens[entry].text !== ',' && tokens[entry].text !== '}') entry += 1
        if (tokens[entry]?.text === '}') break
      }
    }
  }

  const gameIds = new Set<string>()
  for (const path of tree.keys()) {
    const game = gameOf(path)
    if (game !== null) gameIds.add(game)
  }

  for (const [path, text] of tree) {
    // 14, over every file that is text
    if (under(path, 'core') && (isCode(path) || path.endsWith('.css'))) {
      for (const id of gameIds) {
        if (new RegExp(`(?<![A-Za-z0-9_])${id.replace(/[^A-Za-z0-9_]/g, '\\$&')}(?![A-Za-z0-9_])`, 'i').test(text)) say(14, path, `holds the id of the game ${id}`)
      }
    }
  }

  for (const source of sources.values()) {
    const { path, tokens, imports } = source
    const row = rowOf(path)
    const game = gameOf(path)
    const journey = folderAt(path, 3)
    const level = folderAt(path, 4)

    if (row === null) say(1, path, 'fits no row of the layers')
    if (path.endsWith('.tsx') && !under(path, 'core/shell')) say(12, path, 'is a .tsx outside core/shell')
    if (path.endsWith('.test.tsx')) say(29, path, 'is a test that is a .tsx')
    for (const what of source.unread) say(32, path, `holds ${what}`)

    tokens.forEach((token, at) => {
      if (token.kind !== 'word') return
      if (pure.includes(row) && !isTest(path)) {
        if (browserWords.has(token.text)) say(31, path, `uses ${token.text}`)
        if (token.text === 'Math' && tokens[at + 1]?.text === '.' && tokens[at + 2]?.text === 'random') say(31, path, 'uses Math.random')
      }
      if (flagWords.has(token.text) && path !== 'core/shell/flags.ts') say(37, path, `names ${token.text}`)
    })

    const games = new Set<string>()
    for (const one of imports) {
      const target = leads.get(one)
      if (target === undefined) continue
      if (target.is === 'fault') {
        say(3, path, target.says)
        continue
      }
      const file = fileOf(one)
      const name = packageOf(one, path)
      const said = `imports ${one.specifier}`
      const fileRow = file === null ? null : rowOf(file)

      // 4 to 11, a layer's own row
      if (row !== null && isLayer(row)) {
        const layer = held[row]
        if (file !== null && !layer.may.some((may) => may === fileRow)) say(layer.rule, path, said)
        if (name !== null) {
          const allowed = row === 'render' ? isThree(name) : layer.packages.includes(name) || (under(path, 'core/shell/debug') && (name === 'leva' || name === '@react-three/drei'))
          if (!allowed) say(layer.rule, path, said)
        }
      }

      // 12
      if (under(path, 'core/shell') && path.endsWith('.ts')) {
        if (file?.endsWith('.tsx')) say(12, path, `${said}, a .tsx, from a .ts`)
        if (name !== null && name !== 'zustand/vanilla') say(12, path, `${said}, from a .ts`)
      }
      if (file?.endsWith('.css') && !under(path, 'core/shell')) say(12, path, `${said}, a .css, from outside core/shell`)

      if (file !== null) {
        // 13 and 15
        if (under(path, 'core') && (under(file, 'games') || under(file, 'pages') || entries.includes(file))) say(13, path, said)
        if (!under(path, 'core') && under(file, 'core')) {
          const through = row === 'data' ? ['core/index.ts'] : row === 'look' ? ['core/kit.ts', 'core/index.ts'] : row === 'page' ? ['core/page.ts'] : []
          if (!through.includes(file)) say(15, path, said)
        }

        // 19 to 21
        const other = gameOf(file)
        if (game !== null && other !== null && other !== game) say(19, path, said)
        if (game !== null && other === game) {
          if (journey !== null && !under(file, journey)) say(20, path, said)
          if (level !== null && !under(file, level)) say(21, path, said)
        }

        // 25, from the side of what is imported
        if (fileRow === 'page' && file !== 'pages/site.ts') say(25, path, `${said}, a page's script`)
        if (fileRow === 'loaders' && row !== 'page') say(25, path, `${said}, a game's loaders, from what is no page`)

        // 26
        const kind = kindFiles.get(file)
        if (kind) {
          const view = one.typeOnly && [...(views.get(path) ?? [])].some((id) => kind.ids.has(id))
          if (path !== kind.registry && path !== file.replace(/\.tsx?$/, '.test.ts') && !view) say(26, path, `${said}, a kind's file`)
        }

        // 28 and 29
        if (fileName(file) === 'fixture.ts' && !isTest(path) && fileName(path) !== 'fixture.ts' && !(path === 'core/shell/host.ts' && one.form === 'dynamic')) say(28, path, said)
        if (isTest(file)) say(29, path, `${said}, a test`)
      }

      // 22 and 23
      if (row === 'data') {
        if (name !== null || (file !== null && file !== 'core/index.ts' && !(gameOf(file) === game && rowOf(file) === 'data'))) say(22, path, said)
      }
      if (row === 'look') {
        if ((name !== null && !isThree(name)) || (file !== null && file !== 'core/kit.ts' && file !== 'core/index.ts' && !(level !== null && under(file, level)))) say(23, path, said)
      }

      // 24
      if (row === 'loaders') {
        if (one.form !== 'dynamic') say(24, path, `${said}, and not by import()`)
        else if (!(file !== null && gameOf(file) === game && file.endsWith('/look/look.ts'))) say(24, path, `${said}, which is no look of its game`)
      } else if (one.form === 'dynamic') {
        const allowed = file !== null && (under(file, 'core/shell/debug') || file === 'core/game/fixture.ts' || file === 'core/render/looks/proof.ts')
        if (!(under(path, 'core/shell') && allowed)) say(24, path, `${said} by import()`)
      }

      // 25, from the side of a page
      if (row === 'page') {
        const of = file === null ? null : gameOf(file)
        if (path === 'pages/site.ts') say(25, path, said)
        else if (of !== null && (file === `games/${of}/game.ts` || file === `games/${of}/looks.ts`)) games.add(of)
        else if (file !== 'core/page.ts' && file !== 'pages/site.ts') say(25, path, said)
      }

      // 29, a test's own modules
      if (target.is === 'package' && target.name.startsWith('node:') && isTest(path)) {
        if (!(path === self ? nodeForSelf : nodeForTests).includes(target.name)) say(29, path, said)
      }
      if (path === self && (file !== null || name !== null)) say(29, path, said)
    }
    if (row === 'page' && path !== 'pages/site.ts' && !isTest(path) && games.size !== 1) say(25, path, `hands over ${games.size} games`)

    // 16 to 18, an entry's own lines
    if (row === 'entry') {
      const rule = path === 'core/index.ts' ? 16 : path === 'core/kit.ts' ? 17 : 18
      const inLines = new Set<number>()
      for (const one of imports) if (one.form === 'export') for (let at = one.first; at <= one.last; at++) inLines.add(at)
      if (tokens.some((token, at) => !inLines.has(at) && token.text !== ';')) say(rule, path, 'holds more than export … from lines')
      for (const one of imports) {
        const file = fileOf(one)
        if (file === null) say(rule, path, `exports from ${one.specifier}`)
        else if (rule === 16 && !pure.includes(rowOf(file))) say(16, path, `exports from ${one.specifier}`)
        else if (rule === 17 && !(file === 'core/render/look.ts' || under(file, 'core/render/looks') || under(file, 'core/render/kit') || file === 'core/render/quality.ts' || under(file, 'core/canvas') || file === 'core/audio/palette.ts')) say(17, path, `exports from ${one.specifier}`)
      }
      if (rule === 18 && !(imports.length === 1 && imports[0].specifier === './shell/mount.tsx' && !imports[0].typeOnly && imports[0].names.join() === 'mount')) say(18, path, 'holds another line than the one that exports mount')
      if (rule === 16) {
        const reached = reach(path, () => true)
        for (const file of reached.files) {
          if (file === path) continue
          if (file.endsWith('.tsx') || fileName(file) === 'fixture.ts' || !pure.includes(rowOf(file))) say(16, path, `reaches ${file}`)
        }
        for (const name of reached.packages) say(16, path, `reaches the package ${name}`)
      }
    }

    // 27
    const kind = kindFiles.get(path)
    if (kind && reach(path, (one) => !one.typeOnly).files.has(kind.registry)) say(27, path, 'reaches its own registry by value imports')
    if (under(path, 'core/rules/phases') && !isTest(path)) {
      const reached = reach(path, (one) => !one.typeOnly).files
      for (const file of ['core/rules/step.ts', 'core/rules/tuning.ts']) if (reached.has(file)) say(27, path, `reaches ${file} by value imports`)
    }

    // 30
    if (isTest(path)) {
      const reached = reach(path, () => true)
      for (const file of reached.files) if (file.endsWith('.tsx') || file.endsWith('.css')) say(30, path, `reaches ${file}`)
      for (const name of reached.packages) say(30, path, `reaches the package ${name}`)
      if (reached.dynamic) say(30, path, 'reaches a file that writes import()')
    }

    // 34, the clause that fails
    if (kind && kind.registry !== shellRegistry) {
      const isStub = tokens.some((token, at) => token.text === 'stub' && tokens[at - 1]?.text === '=' && tokens[at - 2]?.text !== '=')
      if (isStub !== source.text.startsWith(notBuilt)) say(34, path, isStub ? 'holds = stub and does not begin with the line that says so' : 'begins as not built and holds no = stub')
    }
  }
  return found
}

const brief = (found: readonly Finding[]): string => found.map((one) => `rule ${one.rule}, ${one.file} ${one.says}: ${rules[one.rule]}`).join('\n')

// ───── The planted cases ─────

interface Case {
  readonly name: string
  // The rules that must report it, and no others. A case with none is one the rules must let pass
  readonly rules: readonly number[]
  readonly files: Readonly<Record<string, string>>
}

const lines = (...text: readonly string[]): string => text.join('\n')

// A registry of one verb, and that verb, for the cases about kinds
const oneVerb = { 'core/rules/registry.ts': lines("import { fire } from './verbs/fire.ts'", 'export const verbs = { fire }') }
const fire = { 'core/rules/verbs/fire.ts': 'export const fire = { built: true }' }

// A page as it should be, for the cases about pages
const page = lines(
  "import { mount } from '../core/page.ts'",
  "import { site } from './site.ts'",
  "import { game } from '../games/orchard/game.ts'",
  "import { looks } from '../games/orchard/looks.ts'",
  'mount(game, looks, site)',
)

const cases: readonly Case[] = [
  { name: 'a file that fits no row', rules: [1], files: { 'core/helpers.ts': 'export const one = 1' } },
  { name: 'a file beside the layers, in src itself', rules: [1], files: { 'helpers.ts': 'export const one = 1' } },

  { name: 'a relative import with no extension', rules: [3], files: { 'core/rules/a.ts': "import { b } from './b'" } },
  { name: 'an alias', rules: [3], files: { 'core/render/a.ts': "import { b } from '@/core/render/b.ts'" } },
  { name: 'an import that leaves src', rules: [3], files: { 'core/rules/a.ts': "import config from '../../../vite.config.ts'" } },

  { name: 'the rules passing on another layer, by export … from', rules: [4], files: { 'core/rules/a.ts': "export { rung } from '../scale/ladder.ts'" } },
  { name: 'the rules importing a package', rules: [4], files: { 'core/rules/a.ts': "import { Vector3 } from 'three'" } },
  { name: "the scale importing the rules' types", rules: [5], files: { 'core/scale/a.ts': "import type { World } from '../rules/world.ts'" } },
  { name: 'the game layer importing the canvas kit', rules: [6], files: { 'core/game/a.ts': "import { tile } from '../canvas/tile.ts'" } },
  { name: "the canvas kit importing the rules' types", rules: [7], files: { 'core/canvas/a.ts': "import type { CueKind } from '../rules/cues.ts'" } },
  { name: 'the sound importing the game layer', rules: [8], files: { 'core/audio/a.ts': "import { manifest } from '../game/manifest.ts'" } },
  { name: 'the input importing the sound', rules: [9], files: { 'core/input/a.ts': "import { synth } from '../audio/synth.ts'" } },
  { name: 'the drawing importing React', rules: [10], files: { 'core/render/a.ts': "import { useFrame } from '@react-three/fiber'" } },
  { name: 'the drawing importing the shell', rules: [10], files: { 'core/render/a.ts': "import { store } from '../shell/store.ts'" } },
  { name: 'the drawing importing three, which is its own', rules: [], files: { 'core/render/a.ts': lines("import { Color } from 'three/webgpu'", "import { Sky } from 'three/addons/objects/Sky.js'") } },
  { name: 'the shell importing three', rules: [11], files: { 'core/shell/Hud.tsx': "import { Color } from 'three'" } },
  { name: 'the shell importing leva outside its debug folder', rules: [11], files: { 'core/shell/Hud.tsx': "import { useControls } from 'leva'" } },
  { name: "the shell's debug folder importing leva", rules: [], files: { 'core/shell/debug/Panel.tsx': "import { useControls } from 'leva'" } },

  { name: 'a .tsx outside the shell', rules: [12], files: { 'core/render/Stage.tsx': 'export const Stage = () => null' } },
  { name: "a .ts of the shell importing a .tsx", rules: [12], files: { 'core/shell/host.ts': "import { Game } from './Game.tsx'" } },
  { name: "a .ts of the shell importing a package that is not the plain store's", rules: [12], files: { 'core/shell/store.ts': "import { create } from 'zustand'" } },
  { name: 'a .css imported from outside the shell, by a bare import', rules: [12], files: { 'core/render/stage.ts': "import './stage.css'" } },

  { name: 'the core importing a game', rules: [11, 13], files: { 'core/shell/host.ts': "import { game } from '../../games/orchard/game.ts'" } },
  { name: 'the core importing its own entry', rules: [4, 13], files: { 'core/rules/a.ts': "import { defineLevel } from '../index.ts'" } },
  { name: "a game's id in the core", rules: [14], files: { 'games/orchard/game.ts': "export const id = 'orchard'", 'core/rules/a.ts': lines('// Rows, as Orchard lays them', 'export const rows = 1') } },

  { name: "a game's data reaching past the entry", rules: [15, 22], files: { 'games/orchard/meadow/brook/level.ts': "import { defineLevel } from '../../../../core/rules/level.ts'" } },
  { name: "a look reaching past the kit's entry", rules: [15, 23], files: { 'games/orchard/meadow/brook/look/look.ts': "import { nodes } from '../../../../../core/render/kit/nodes.ts'" } },
  { name: "a page reaching the core by the data's entry", rules: [15, 25], files: { 'pages/orchard.ts': lines(page, "import { defineLevel } from '../core/index.ts'") } },

  { name: 'the pure entry with a line that is no export … from', rules: [16], files: { 'core/index.ts': lines("import { checkLevel } from './rules/check.ts'", 'export { checkLevel }') } },
  { name: 'the pure entry exporting from the drawing', rules: [16], files: { 'core/index.ts': "export * from './render/look.ts'" } },
  { name: 'the pure entry reaching another layer through what it exports', rules: [6, 16], files: { 'core/index.ts': "export * from './game/manifest.ts'", 'core/game/manifest.ts': "import type { Look } from '../render/look.ts'" } },
  { name: 'the pure entry exporting a fixture', rules: [16, 28], files: { 'core/index.ts': "export * from './rules/fixture.ts'" } },
  { name: 'the pure entry as it should be', rules: [], files: { 'core/index.ts': lines("export * from './rules/level.ts'", "export type * from './scale/ladder.ts'", "export { validateGame, type Manifest } from './game/manifest.ts'") } },
  { name: "the kit's entry exporting the rules", rules: [17], files: { 'core/kit.ts': "export * from './rules/step.ts'" } },
  { name: "the page's entry with a second line", rules: [18], files: { 'core/page.ts': lines("export { mount } from './shell/mount.tsx'", "export { Game } from './shell/Game.tsx'") } },

  { name: 'a game importing another', rules: [19, 22], files: { 'games/orchard/game.ts': "import { game } from '../tidepool/game.ts'" } },
  { name: "a journey importing its game's manifest", rules: [20], files: { 'games/orchard/meadow/journey.ts': "import { axes } from '../game.ts'" } },
  { name: "a level importing its journey's file", rules: [21], files: { 'games/orchard/meadow/brook/level.ts': "import { journey } from '../journey.ts'" } },
  { name: "a level importing its game's manifest", rules: [20, 21], files: { 'games/orchard/meadow/brook/level.ts': "import { axes } from '../../game.ts'" } },
  { name: "a game's data importing a package", rules: [22], files: { 'games/orchard/game.ts': "import { create } from 'zustand/vanilla'" } },
  { name: "a game's data naming its look, by import()", rules: [22, 24], files: { 'games/orchard/meadow/brook/level.ts': "export const look = () => import('./look/look.ts')" } },
  { name: "a game's data as it should be, with its test", rules: [], files: { 'games/orchard/meadow/brook/level.ts': "import { defineLevel } from '../../../../core/index.ts'", 'games/orchard/meadow/brook/level.test.ts': lines("import test from 'node:test'", "import { level } from './level.ts'") } },
  { name: 'a look importing React', rules: [23], files: { 'games/orchard/meadow/brook/look/look.ts': "import { useFrame } from '@react-three/fiber'" } },
  { name: "a look importing another level's file", rules: [21, 23], files: { 'games/orchard/meadow/brook/look/look.ts': "import { level } from '../../pond/level.ts'" } },
  { name: 'a look as it should be', rules: [], files: { 'games/orchard/meadow/brook/look/look.ts': lines("import { nodes } from '../../../../../core/kit.ts'", "import { Color } from 'three'", "import { tiles } from './tiles.ts'", "import { level } from '../level.ts'") } },

  { name: "a game's loaders with a static import, though only of a type", rules: [24], files: { 'games/orchard/looks.ts': "import type { Look } from './meadow/brook/look/look.ts'" } },
  { name: "a game's loaders loading what is no look", rules: [24], files: { 'games/orchard/looks.ts': "export const looks = { brook: () => import('./meadow/brook/level.ts') }" } },
  { name: "a game's loaders as they should be", rules: [], files: { 'games/orchard/looks.ts': "export const looks = { brook: () => import('./meadow/brook/look/look.ts') }" } },
  { name: 'an import() outside the shell', rules: [24], files: { 'core/render/stage.ts': "export const proof = () => import('./looks/proof.ts')" } },
  { name: "the shell's host loading the fixture, by import()", rules: [], files: { 'core/shell/host.ts': "export const fixture = () => import('../game/fixture.ts')" } },

  { name: 'a page as it should be', rules: [], files: { 'pages/orchard.ts': page } },
  { name: 'a page handing over two games', rules: [25], files: { 'pages/orchard.ts': lines(page, "import { game as other } from '../games/tidepool/game.ts'") } },
  { name: "the site's prefix importing anything", rules: [25], files: { 'pages/site.ts': "import { mount } from '../core/page.ts'" } },
  { name: "a page importing another page's script", rules: [25], files: { 'pages/both.ts': lines(page, "import './orchard.ts'") } },
  { name: "a game's data importing its loaders", rules: [22, 25], files: { 'games/orchard/game.ts': "import { looks } from './looks.ts'" } },

  { name: "a phase importing a kind's file", rules: [26], files: { ...oneVerb, ...fire, 'core/rules/phases/verb.ts': lines("import { fire } from '../verbs/fire.ts'", 'export const verb = fire') } },
  { name: "a phase importing a family's type file, which is no kind's", rules: [], files: { ...oneVerb, ...fire, 'core/rules/phases/verb.ts': "import type { Verb } from '../verbs/verb.ts'" } },
  {
    name: "a kind's file imported by its registry, its own test and, for its types, its view",
    rules: [],
    files: {
      'core/game/registry.ts': lines("import { count } from './beats/count.ts'", "import { words } from './beats/words.ts'", 'export const beats = { count, words }'),
      'core/game/beats/count.ts': 'export const count = { built: true }',
      'core/game/beats/count.test.ts': "import { count } from './count.ts'",
      'core/shell/registry.tsx': lines("import { Counter } from './beats/Counter.tsx'", "import { Words } from './beats/Words.tsx'", 'export const beatViews = { count: Counter, words: Words, fuse: null }'),
      'core/shell/beats/Counter.tsx': "import type { CountView } from '../../game/beats/count.ts'",
    },
  },
  {
    name: "a kind's file imported, for its types, by the view of another kind",
    rules: [26],
    files: {
      'core/game/registry.ts': lines("import { count } from './beats/count.ts'", 'export const beats = { count }'),
      'core/shell/registry.tsx': lines("import { Words } from './beats/Words.tsx'", 'export const beatViews = { words: Words }'),
      'core/shell/beats/Words.tsx': "import type { CountView } from '../../game/beats/count.ts'",
    },
  },

  { name: 'a kind importing its registry', rules: [27], files: { ...oneVerb, 'core/rules/verbs/fire.ts': lines("import { verbs } from '../registry.ts'", 'export const fire = { built: true, verbs }') } },
  { name: 'a kind reaching its registry through the tuning', rules: [27], files: { ...oneVerb, 'core/rules/verbs/fire.ts': "import { tuning } from '../tuning.ts'", 'core/rules/tuning.ts': "import { verbs } from './registry.ts'" } },
  { name: 'a kind naming its registry and the tuning for their types', rules: [], files: { ...oneVerb, 'core/rules/verbs/fire.ts': lines("import type { Kinds } from '../registry.ts'", "import type { Tuning } from '../tuning.ts'"), 'core/rules/tuning.ts': "import { verbs } from './registry.ts'" } },
  { name: "a phase importing the step's list", rules: [27], files: { 'core/rules/phases/steer.ts': "import { phases } from '../step.ts'" } },
  { name: 'a phase importing the tuning', rules: [27], files: { 'core/rules/phases/steer.ts': "import { tuning } from '../tuning.ts'" } },
  { name: "a phase naming the step for its types, and taking the one stub", rules: [], files: { 'core/rules/phases/steer.ts': lines("import { stubPhase } from '../kind.ts'", "import type { Phase } from '../step.ts'"), 'core/rules/kind.ts': "import type { Phase } from './step.ts'" } },

  { name: 'a fixture imported by what is no test', rules: [28], files: { 'core/rules/run.ts': "import { fixtureLevel } from './fixture.ts'" } },
  { name: 'a fixture imported by a test and by another fixture', rules: [], files: { 'core/rules/run.test.ts': "import { fixtureLevel } from './fixture.ts'", 'core/game/fixture.ts': "import { fixtureLevel } from '../rules/fixture.ts'" } },

  { name: 'a test reading files', rules: [29], files: { 'core/rules/a.test.ts': "import { readFileSync } from 'node:fs'" } },
  { name: 'a file importing a test', rules: [29], files: { 'core/rules/a.ts': "import { helper } from './b.test.ts'" } },
  { name: 'a test that is a .tsx', rules: [29], files: { 'core/shell/Hud.test.tsx': 'export {}' } },
  { name: 'this test importing a file of the repository', rules: [29], files: { 'core/boundaries.test.ts': "import { kinds } from './rules/registry.ts'" } },
  { name: "a test with Node's two modules, beside what it tests", rules: [], files: { 'core/rules/a.test.ts': lines("import assert from 'node:assert/strict'", "import test from 'node:test'", "import { a } from './a.ts'") } },

  { name: 'a test reaching a package through what it tests', rules: [30], files: { 'core/render/quality.test.ts': "import { quality } from './quality.ts'", 'core/render/quality.ts': "import { MathUtils } from 'three'" } },
  { name: 'a test reaching a file that writes import()', rules: [30], files: { 'core/shell/flags.test.ts': "import { flags } from './flags.ts'", 'core/shell/flags.ts': "import type { Host } from './host.ts'", 'core/shell/host.ts': "export const fixture = () => import('../game/fixture.ts')" } },

  { name: 'the rules drawing a number of their own', rules: [31], files: { 'core/rules/random.ts': 'export const next = (): number => Math.random()' } },
  { name: 'the game layer reading storage', rules: [31], files: { 'core/game/progress.ts': "export const read = (): string | null => localStorage.getItem('progress')" } },
  { name: "the browser's words in a comment, in a string, in a test and as another word", rules: [], files: { 'core/rules/a.ts': lines('// performance is no word here', "export const label = 'window'", 'export type Open = Window'), 'core/rules/a.test.ts': 'export const now = Date.now()' } },

  { name: 'an import() of a name worked out as it runs', rules: [32], files: { 'core/shell/host.ts': 'export const load = (name: string) => import(name)' } },
  { name: 'an import that is no form of rule 2', rules: [32], files: { 'core/rules/a.ts': "import fs = require('fs')" } },
  { name: 'the word from before a quote, in no import', rules: [32], files: { 'core/rules/a.ts': "export default from './b.ts'" } },
  { name: 'import.meta, and the two words quoted and in a comment', rules: [], files: { 'core/rules/a.test.ts': lines('// import this from that', 'export const here = import.meta.dirname', 'export const text = `import a from ${here}`', "export const spans = [{ from: 1, to: 2 }, 'from']") } },

  { name: 'a kind that is a stub and does not say so', rules: [34], files: { ...oneVerb, 'core/rules/verbs/fire.ts': lines("import { stub } from '../kind.ts'", 'export const fire = stub') } },
  { name: 'a kind that says it is not built, and is', rules: [34], files: { ...oneVerb, 'core/rules/verbs/fire.ts': lines(notBuilt, 'export const fire = { built: true }') } },
  { name: 'a kind that is a stub and says so', rules: [], files: { ...oneVerb, 'core/rules/verbs/fire.ts': lines(notBuilt, "import { stub } from '../kind.ts'", 'export const fire = stub') } },

  { name: "the page's address read outside the one module that reads flags", rules: [37], files: { 'core/shell/host.ts': 'export const flags = new URLSearchParams(location.search)' } },
  { name: "the page's address read by the one module that reads flags", rules: [], files: { 'core/shell/flags.ts': 'export const flags = new URLSearchParams(location.search)' } },
]

// ───── The tests ─────

// Every file under src, by its path from there, with its text where it is one the rules read
function load(): Map<string, string> {
  const root = join(import.meta.dirname, '..')
  const tree = new Map<string, string>()
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const full = join(entry.parentPath, entry.name)
    const path = relative(root, full).split(sep).join('/')
    tree.set(path, isCode(path) || path.endsWith('.css') ? readFileSync(full, 'utf8') : '')
  }
  return tree
}

const tree = load()

await test('the scanner reads every form of import, and tells type-only ones apart', () => {
  const source = read('a.ts', lines(
    "import a, { b, c as d, type E } from './one.ts'",
    "import type { F } from './two.ts'",
    "import * as g from './three.ts'",
    "import './four.css'",
    "export { h, i as j } from './five.ts'",
    "export type * from './six.ts'",
    "export * as k from './seven.ts'",
    "const l = await import('./eight.ts')",
    "import type from './nine.ts'",
  ))
  assert.deepEqual(source.imports.map((one) => [one.form, one.typeOnly, one.specifier, one.names.join(' ')]), [
    ['from', false, './one.ts', 'a b d E'],
    ['from', true, './two.ts', 'F'],
    ['from', false, './three.ts', 'g'],
    ['bare', false, './four.css', ''],
    ['export', false, './five.ts', 'h j'],
    ['export', true, './six.ts', '*'],
    ['export', false, './seven.ts', '*'],
    ['dynamic', false, './eight.ts', ''],
    ['from', false, './nine.ts', 'type'],
  ])
  assert.deepEqual(source.unread, [])
})

await test('the scanner takes nothing quoted, commented or in a template for code', () => {
  const source = read('a.ts', lines(
    "// import x from './comment.ts'",
    "/* import('./block.ts') */",
    "const a = \"import y from './string.ts'\"",
    "const b = `import z from './template.ts' ${await import('./inside.ts')} and from './after.ts'`",
    "const c = /import w from '.\\/regex.ts'/.test(a) ? 1 / 2 : 3",
    "const d = a.length / 2 + import.meta.dirname.length / 2",
    "export { a, b, c, d }",
  ))
  assert.deepEqual(source.imports.map((one) => one.specifier), ['./inside.ts'])
  assert.deepEqual(source.unread, [])
})

await test('every planted case is reported by exactly the rules it names', (t) => {
  const wrong: string[] = []
  for (const planted of cases) {
    const found = inspect(new Map(Object.entries(planted.files)), new Set())
    const reported = [...new Set(found.map((one) => one.rule))].sort((a, b) => a - b)
    t.diagnostic(`${planted.name}: ${reported.length > 0 ? `reported by ${reported.join(' and ')}` : 'let pass'}`)
    if (reported.join() !== [...planted.rules].sort((a, b) => a - b).join()) wrong.push(`${planted.name}: named ${planted.rules.join(', ') || 'none'}, reported by ${reported.join(', ') || 'none'}\n${brief(found)}`)
  }
  assert.deepEqual(wrong, [])
})

await test('a case is planted for every rule that can be checked, and in every form of import', () => {
  const planted = new Set(cases.flatMap((one) => one.rules))
  assert.deepEqual(checked.filter((rule) => !planted.has(rule)), [])
  assert.equal(rules.length, 38)
  const forms = new Set<string>()
  for (const one of cases) {
    if (one.rules.length === 0) continue
    for (const [path, text] of Object.entries(one.files)) for (const each of read(path, text).imports) forms.add(each.form)
  }
  assert.deepEqual([...forms].sort(), ['bare', 'dynamic', 'export', 'from'])
})

await test('the tree under src breaks no rule', () => {
  assert.equal(brief(inspect(tree, unplaced)), '')
})

await test('the files not yet placed are still there, and would break the rules were they held to them', () => {
  for (const path of unplaced) assert.ok(tree.has(path), `${path} is listed as not yet placed, and is gone`)
  const found = new Set(inspect(tree, new Set()).map((one) => one.file))
  assert.deepEqual([...found].sort(), [...unplaced].sort())
})

await test('every file not built yet is reported, by layer and by game', (t) => {
  const stubs = new Map<string, string[]>()
  for (const [path, text] of tree) {
    if (!isCode(path) || !text.startsWith(notBuilt)) continue
    const parts = path.split('/')
    const group = parts.slice(0, 2).join('/')
    stubs.set(group, [...(stubs.get(group) ?? []), parts.slice(2).join('/')])
  }
  let count = 0
  for (const group of [...stubs.keys()].sort()) {
    const files = stubs.get(group) ?? []
    count += files.length
    t.diagnostic(`not built yet, ${group} (${files.length}): ${files.sort().join(' ')}`)
  }
  t.diagnostic(`not built yet, in all: ${count}`)
})
