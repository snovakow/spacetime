// Serves the page to a phone over HTTPS on the local network, with no package. Safari on an iPhone runs a page
// from a plain-HTTP address without compiling its JavaScript, far too slowly to judge a level by, and compiles the
// same page over HTTPS once a certificate made on this Mac has been accepted at its warning.
//
//   node checks/secure.mjs                  starts the dev server, on this Mac alone, and serves it securely
//   node checks/secure.mjs --front <port>   serves securely a server already running on this Mac, such as a
//                                           preview over a build, and starts none
//
// Options: --port <n>, the secure port, 5443 unless given; --dev <n>, the port of the dev server it starts, 5444
// unless given; --address <ip>, the address on the network to serve and certify, in place of the Mac's own.
//
// Every request and every WebSocket upgrade is passed through with its Host set to the server's own, since Vite
// blocks a host name it does not know, as the Mac's .local name is. The certificate is self-signed, made with
// macOS's own openssl the first time it is needed and kept in checks/certificate/, which git ignores. A phone
// remembers its exception by the certificate, so it is made again only where it is missing, has run out, or
// lacks the address or the name the Mac has now. Stopped, by an interrupt or a termination, it stops what it
// started.
import { execFileSync, spawn } from 'node:child_process'
import { X509Certificate, createPrivateKey } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { connect, createServer as createPlainServer } from 'node:net'
import { hostname, networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const folder = join(here, 'certificate')
const keyPath = join(folder, 'key.pem')
const certPath = join(folder, 'cert.pem')
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const day = 24 * 60 * 60 * 1000

function fail(message) {
  console.error(message)
  process.exit(1)
}

// The command line, each option a name and a value
function options(words) {
  const given = { port: 5443, dev: 5444, front: null, address: null }
  for (let at = 0; at < words.length; at += 2) {
    const [name, value] = [words[at], words[at + 1]]
    if (value === undefined || !['--port', '--dev', '--front', '--address'].includes(name)) {
      fail('Usage: node checks/secure.mjs [--front <port>] [--port <secure port>] [--dev <dev server port>] [--address <ip>]')
    }
    if (name === '--address') {
      given.address = value
      continue
    }
    const port = Number(value)
    if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`${name} takes a port, not ${value}`)
    given[name.slice(2)] = port
  }
  // 5173 is Vite's own port, where a server of the developer's may be running; this script never listens there
  for (const name of ['port', 'dev']) if (given[name] === 5173) fail(`--${name} cannot be 5173: that port is left to a server of your own.`)
  if (given.front === given.port) fail('--front and --port cannot be the same port.')
  if (given.front === null && given.dev === given.port) fail('--dev and --port cannot be the same port.')
  return given
}

// The Mac's address on the network: the one on the interface of its default route, or else the first it has
function lanAddress() {
  let device
  try {
    device = /interface: (\S+)/.exec(execFileSync('/sbin/route', ['-n', 'get', 'default'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.[1]
  } catch {
    device = undefined
  }
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).filter((one) => one.family === 'IPv4' && !one.internal && !one.address.startsWith('169.254.')).map((one) => ({ name, address: one.address })),
  )
  return (all.find((one) => one.name === device) ?? all[0])?.address
}

// The name the Mac answers to on the network by Bonjour
function localName() {
  try {
    return `${execFileSync('/usr/sbin/scutil', ['--get', 'LocalHostName'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()}.local`
  } catch {
    const name = hostname()
    return name.endsWith('.local') ? name : `${name}.local`
  }
}

// The certificate and its key, kept where one is there that serves, or else made. It names the Mac's address, its
// .local name and localhost, and lasts 397 days, under the 398 that Apple's devices take
function certificate(name, address) {
  const wanted = [`DNS:${name}`, 'DNS:localhost', `IP Address:${address}`]
  let reason = 'there was none'
  if (existsSync(certPath) && existsSync(keyPath)) {
    try {
      const x509 = new X509Certificate(readFileSync(certPath))
      const names = (x509.subjectAltName ?? '').split(', ').map((one) => one.toLowerCase())
      const lacks = wanted.filter((one) => !names.includes(one.toLowerCase()))
      if (!x509.checkPrivateKey(createPrivateKey(readFileSync(keyPath)))) reason = 'its key did not match it'
      else if (Date.parse(x509.validTo) < Date.now() + day) reason = `it ran out on ${x509.validTo}`
      else if (lacks.length > 0) reason = `it lacked ${lacks.join(', ')}`
      else return { x509, made: null }
    } catch {
      reason = 'it could not be read'
    }
  }
  // The folder is its owner's alone before the key is written into it, and the key after
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  chmodSync(folder, 0o700)
  rmSync(keyPath, { force: true })
  rmSync(certPath, { force: true })
  try {
    execFileSync(
      '/usr/bin/openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes', '-days', '397', '-subj', '/CN=Spacetime on this Mac', '-keyout', keyPath, '-out', certPath,
        '-addext', `subjectAltName=DNS:${name},DNS:localhost,IP:${address}`, '-addext', 'extendedKeyUsage=serverAuth'],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
  } catch (error) {
    fail(`openssl could not make the certificate: ${error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : String(error)}`)
  }
  chmodSync(keyPath, 0o600)
  chmodSync(certPath, 0o644)
  return { x509: new X509Certificate(readFileSync(certPath)), made: reason }
}

// Whether something answers on a port of this Mac, at one of its own addresses
const answers = (port, host) =>
  new Promise((done) => {
    const socket = connect({ port, host })
    socket.setTimeout(1000, () => {
      socket.destroy()
      done(false)
    })
    socket.once('connect', () => {
      socket.destroy()
      done(true)
    })
    socket.once('error', () => done(false))
  })

// Whether a port is free to listen on, at every address
const free = (port) =>
  new Promise((done) => {
    const server = createPlainServer()
    server.once('error', () => done(false))
    server.listen({ port }, () => server.close(() => done(true)))
  })

const taken = async (port) => (await answers(port, '127.0.0.1')) || (await answers(port, '::1')) || !(await free(port))

const given = options(process.argv.slice(2))
const address = given.address ?? lanAddress()
if (!address) fail('This Mac has no address on a network, so no phone can reach it. Nothing was started.')
const name = localName()

// Where the requests go: the server given, at whichever of this Mac's own addresses it answers, or the dev server
// started here, which listens on 127.0.0.1 alone
let target
if (given.front !== null) {
  const host = (await answers(given.front, '127.0.0.1')) ? '127.0.0.1' : (await answers(given.front, '::1')) ? '::1' : null
  if (!host) fail(`Nothing answers on port ${String(given.front)} on this Mac, so there is nothing to serve. Nothing was started.`)
  target = { host, port: given.front }
} else {
  if (await taken(given.dev)) fail(`Port ${given.dev}, for the dev server, is taken. Give another with --dev, or front what runs there with --front ${given.dev}. Nothing was started.`)
  target = { host: '127.0.0.1', port: given.dev }
}
if (await taken(given.port)) fail(`Port ${given.port}, for the secure address, is taken. Give another with --port. Nothing was started.`)

const { x509, made } = certificate(name, address)
// Vite allows localhost as a host whatever its settings
const own = `localhost:${target.port}`
const sockets = new Set()

function pass(incoming, outgoing) {
  const upstream = request({ host: target.host, port: target.port, method: incoming.method, path: incoming.url, headers: { ...incoming.headers, host: own } }, (answer) => {
    outgoing.writeHead(answer.statusCode ?? 502, answer.headers)
    answer.pipe(outgoing)
  })
  upstream.on('error', () => {
    if (outgoing.headersSent) outgoing.destroy()
    else outgoing.writeHead(502, { 'content-type': 'text/plain' }).end(`Nothing answers on port ${target.port} on this Mac.\n`)
  })
  outgoing.on('close', () => upstream.destroy())
  incoming.pipe(upstream)
}

// An upgrade, which Vite's socket for changes to the code is, goes through as raw bytes once its request is written
function upgrade(incoming, socket, head) {
  sockets.add(socket)
  const upstream = connect({ host: target.host, port: target.port }, () => {
    const lines = [`${incoming.method} ${incoming.url} HTTP/${incoming.httpVersion}`]
    for (let at = 0; at < incoming.rawHeaders.length; at += 2) {
      const field = incoming.rawHeaders[at]
      lines.push(`${field}: ${field.toLowerCase() === 'host' ? own : incoming.rawHeaders[at + 1]}`)
    }
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (head.length > 0) upstream.write(head)
    upstream.pipe(socket)
    socket.pipe(upstream)
  })
  upstream.on('error', () => socket.destroy())
  upstream.on('close', () => socket.destroy())
  socket.on('error', () => upstream.destroy())
  socket.on('close', () => {
    upstream.destroy()
    sockets.delete(socket)
  })
}

const server = createServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, pass)
server.on('upgrade', upgrade)
// A phone that has not yet accepted the certificate closes its connection, which is no fault of this server's
server.on('tlsClientError', () => {})
await new Promise((done) => {
  server.once('error', (error) => fail(`Port ${given.port} could not be listened on (${String(error.code ?? error)}). Nothing was started.`))
  server.listen({ port: given.port }, done)
})

let dev = null
let stopping = false

// Whether a process group still has a process in it
function alive(group) {
  try {
    process.kill(-group, 0)
    return true
  } catch {
    return false
  }
}

async function stop(code) {
  if (stopping) return
  stopping = true
  server.close()
  server.closeAllConnections()
  for (const socket of sockets) socket.destroy()
  if (dev) {
    // The dev server runs in a group of its own, npm, its shell and Vite together, so all three are stopped
    try {
      process.kill(-dev.pid, 'SIGTERM')
    } catch {
      // Gone already
    }
    for (let tries = 0; tries < 50 && alive(dev.pid); tries++) await sleep(100)
    if (alive(dev.pid)) {
      try {
        process.kill(-dev.pid, 'SIGKILL')
      } catch {
        // Gone already
      }
    }
  }
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void stop(0))
process.on('uncaughtException', (error) => {
  console.error(error)
  void stop(1)
})

if (given.front === null) {
  // The project's own dev script, as it is, told only its port and to listen on this Mac alone
  dev = spawn('npm', ['run', 'dev', '--', '--port', String(given.dev), '--strictPort', '--host', '127.0.0.1'], { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const stream of [dev.stdout, dev.stderr]) {
    let rest = ''
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) if (line.trim()) console.log(`  dev server | ${line}`)
    })
  }
  dev.on('exit', () => {
    if (stopping) return
    console.error('The dev server stopped, so this stops too.')
    void stop(1)
  })
  let ready = false
  for (let tries = 0; tries < 600 && !ready; tries++) {
    await sleep(100)
    ready = await answers(given.dev, '127.0.0.1')
  }
  if (!ready) {
    console.error(`The dev server did not answer on port ${given.dev} within a minute.`)
    await stop(1)
  }
}

const at = (host) => `https://${host}:${given.port}/`
console.log(
  [
    '',
    `${given.front === null ? `The dev server, on port ${given.dev} of this Mac alone,` : `The server on port ${String(given.front)}`} is served securely at:`,
    '',
    `  ${at(address)}`,
    `  ${at(name)}`,
    `  ${at('localhost')}   (on this Mac)`,
    '',
    'On the iPhone, open the address in a new tab in Safari, typed or pasted, and never by a link from a plain-HTTP',
    'page in the same tab, since a page reached that way may run without its compiler. At "This Connection Is Not',
    'Private", tap Show Details, then "visit this website", then Visit Website. The phone remembers that until the',
    'certificate is made again.',
    '',
    `The certificate: ${made ? `made now, since ${made}` : 'kept'}; SHA-256 ${x509.fingerprint256}; valid to ${x509.validTo}.`,
    'Stop with Ctrl-C.',
    '',
  ].join('\n'),
)
