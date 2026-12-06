// The checks of the secure address that checks/secure.mjs serves a phone: what it answers at each of the Mac's
// names, trusting its certificate alone; Greenwood's pilot run through it in headless Chrome, on each backend and
// by each name; the same through it in front of a preview over a build; when its certificate is kept and when it
// is made again; and that a port taken starts nothing and a stop leaves nothing listening. It builds the project
// once, for the preview, and prints one table.
//
//   node checks/secure-checks.mjs
import { execFileSync, spawn } from 'node:child_process'
import { X509Certificate, createHash } from 'node:crypto'
import { readFileSync, rmSync, statSync } from 'node:fs'
import { get as plainGet } from 'node:http'
import { get as secureGet } from 'node:https'
import { connect, createServer } from 'node:net'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { launch, sleep } from './drive.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = dirname(here)
const certPath = join(here, 'certificate', 'cert.pem')
const keyPath = join(here, 'certificate', 'key.pem')
const securePort = 5443
const devPort = 5444
const previewPort = 5445
const pilot = '?level=greenwood&pilot&seed=1'
// What Greenwood's own test holds of the pilot's run on the first seed
const held = { finished: true, count: 1541, stars: 2, ticks: 3600 }
const rows = []
// Every run of the script these checks start, stopped where the checks end early
const runs = new Set()
process.on('exit', () => {
  for (const run of runs) if (run.exitCode === null) run.kill('SIGTERM')
})
const row = (item, measured, pass) => {
  rows.push({ item, measured, pass })
  console.log(`${pass ? 'pass' : 'FAIL'} | ${item} | ${measured}`)
}

// The servers listening on a port, as lsof gives them: each process and the address it listens at
function listening(port) {
  try {
    const found = []
    for (const line of execFileSync('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpcn'], { encoding: 'utf8' }).split('\n')) {
      if (line.startsWith('p')) found.push({ pid: line.slice(1), command: '', names: [] })
      else if (line.startsWith('c')) found[found.length - 1].command = line.slice(1)
      else if (line.startsWith('n')) found[found.length - 1].names.push(line.slice(1))
    }
    return found.map((one) => `${one.command} ${one.pid} ${one.names.join(',')}`)
  } catch {
    return []
  }
}
const children = (pid) => {
  try {
    return execFileSync('/usr/bin/pgrep', ['-P', String(pid)], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  } catch {
    return []
  }
}
const vites = (port) => {
  try {
    return execFileSync('/usr/bin/pgrep', ['-f', `vite.*--port ${port}`], { encoding: 'utf8' }).trim().split('\n').filter(Boolean)
  } catch {
    return []
  }
}
const fingerprint = () => new X509Certificate(readFileSync(certPath)).fingerprint256
const names = () => new X509Certificate(readFileSync(certPath)).subjectAltName

// A run of the script: its output as it comes, and a promise of its exit code
function secure(...args) {
  const child = spawn(process.execPath, [join(here, 'secure.mjs'), ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  runs.add(child)
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  const exited = new Promise((done) => child.once('exit', (code, signal) => done(code ?? signal)))
  return {
    child,
    exited,
    output: () => output,
    // Ready once it prints how it is stopped, or done where it exits first
    ready: async () => {
      for (let tries = 0; tries < 600; tries++) {
        if (output.includes('Stop with Ctrl-C.') || child.exitCode !== null) return
        await sleep(100)
      }
      throw new Error(`The script did not start:\n${output}`)
    },
    stop: async (signal) => {
      child.kill(signal)
      return exited
    },
  }
}

// A request over HTTPS trusting this certificate alone, or plain HTTP: its status, type, length and hash, or the
// code of what failed
const fetchOne = (url, trusted = true) =>
  new Promise((done) => {
    const options = url.startsWith('https:') ? { ca: readFileSync(certPath), agent: false, rejectUnauthorized: trusted } : { agent: false }
    const request = (url.startsWith('https:') ? secureGet : plainGet)(url, options, (answer) => {
      const parts = []
      answer.on('data', (part) => parts.push(part))
      answer.on('end', () => {
        const body = Buffer.concat(parts)
        done({ status: answer.statusCode, type: answer.headers['content-type'], bytes: body.length, hash: createHash('sha256').update(body).digest('hex').slice(0, 16) })
      })
    })
    request.on('error', (error) => done({ error: error.code ?? error.message }))
    request.setTimeout(10000, () => request.destroy(new Error('timed out')))
  })

const refused = (host, port) =>
  new Promise((done) => {
    const socket = connect({ host, port })
    socket.once('connect', () => {
      socket.destroy()
      done('accepted')
    })
    socket.once('error', (error) => done(error.code))
  })

// What a load gives that is not the page's own: Chrome's own request for a favicon, which the site has none of,
// and the warning React Three Fiber gives for the clock it makes from three
const notOwn = /favicon\.ico|THREE\.Clock: This module has been deprecated/

// Greenwood's pilot run through an address, in a tab of its own: whether the page is a secure context, the
// backend it read back, its result, what failed and what it logged as an error or a warning, of its own and not,
// and whether Vite's socket connected
async function play(chrome, url, { result = true } = {}) {
  const page = await chrome.page()
  try {
    await page.goto(url, result ? 'document.querySelector("#stage")?.dataset.result' : 'document.querySelector("#stage")?.dataset.backend', 240000)
    const read = await page.attributes()
    return {
      secure: await page.evaluate('window.isSecureContext'),
      backend: read.backend,
      result: read.result,
      failed: page.failed.filter((line) => !notOwn.test(line)),
      noisy: page.log.filter((line) => /^(error|warning|exception|assert|log error|log warning)/.test(line) && !notOwn.test(line) && !/status of 404/.test(line)),
      others: [...page.failed, ...page.log.filter((line) => /^(error|warning|exception|assert|log error|log warning)/.test(line))].filter((line) => notOwn.test(line) || /status of 404/.test(line)),
      socket: page.log.some((line) => line.includes('[vite] connected')),
    }
  } finally {
    await page.close()
  }
}
const sameResult = (result) => result && ['finished', 'count', 'stars', 'ticks'].every((key) => result[key] === held[key])
const said = (one) =>
  `secure context ${one.secure}, backend ${one.backend}, result ${JSON.stringify(one.result && { finished: one.result.finished, count: one.result.count, stars: one.result.stars, ticks: one.result.ticks })}, ${one.failed.length} failed requests${one.failed.length ? ` (${one.failed.join('; ')})` : ''}, ${one.noisy.length} errors or warnings of its own${one.noisy.length ? ` (${one.noisy.join('; ')})` : ''}${one.others.length ? `; not its own: ${[...new Set(one.others)].join('; ')}` : ''}${one.socket === undefined ? '' : `, Vite's socket ${one.socket ? 'connected' : 'not connected'}`}`

const before5173 = listening(5173)
for (const port of [securePort, devPort, previewPort, 9341]) {
  if (listening(port).length > 0) throw new Error(`Port ${port} is taken: ${listening(port).join('; ')}`)
}

// The certificate, made by the first run since there is none
rmSync(join(here, 'certificate'), { recursive: true, force: true })
const first = secure()
await first.ready()
const lan = /https:\/\/(\d+\.\d+\.\d+\.\d+):/.exec(first.output())?.[1]
const local = /https:\/\/([^/:]+\.local):/.exec(first.output())?.[1]
const firstPrint = fingerprint()
row('certificate made on the first run', `${/The certificate: [^;]*/.exec(first.output())?.[0]}; names ${names()}; ${new X509Certificate(readFileSync(certPath)).validFrom} to ${new X509Certificate(readFileSync(certPath)).validTo}`, first.output().includes('made now, since there was none'))
const days = (Date.parse(new X509Certificate(readFileSync(certPath)).validTo) - Date.parse(new X509Certificate(readFileSync(certPath)).validFrom)) / 86400000
row('valid no longer than 398 days', `${days} days`, days <= 398)
const keyMode = (statSync(keyPath).mode & 0o777).toString(8)
const folderMode = (statSync(join(here, 'certificate')).mode & 0o777).toString(8)
row("the key is its owner's alone", `key ${keyMode}, folder ${folderMode}`, keyMode === '600' && folderMode === '700')

// Served, by each name, trusting this certificate alone
const served = []
for (const host of ['localhost', lan, local]) {
  for (const path of ['/', '/src/pages/spacetime.ts']) {
    const one = await fetchOne(`https://${host}:${securePort}${path}`)
    served.push({ host, path, ...one })
  }
}
row('document and module answer 200 over HTTPS at each name', served.map((one) => `${one.host}${one.path} ${one.status ?? one.error} ${one.type ?? ''}`).join('; '), served.every((one) => one.status === 200))
const direct = await fetchOne(`http://127.0.0.1:${devPort}/`)
const viaSecure = served.find((one) => one.host === lan && one.path === '/')
row('the document through the secure address is the dev server\'s own', `${viaSecure.bytes} bytes ${viaSecure.hash} against ${direct.bytes} bytes ${direct.hash}`, viaSecure.hash === direct.hash)
const lacking = await fetchOne(`https://127.0.0.1:${securePort}/`)
const untrusted = await new Promise((done) => {
  const request = secureGet(`https://localhost:${securePort}/`, { agent: false }, (answer) => done(String(answer.statusCode)))
  request.on('error', (error) => done(error.code))
})
row('a name the certificate lacks fails, and so does a request that does not trust it', `127.0.0.1: ${lacking.error ?? lacking.status}; localhost with the system's roots alone: ${untrusted}`, lacking.error === 'ERR_TLS_CERT_ALTNAME_INVALID' && untrusted === 'DEPTH_ZERO_SELF_SIGNED_CERT')
row('the dev server answers on this Mac alone', `listening ${listening(devPort).join('; ')}; at 127.0.0.1 ${await refused('127.0.0.1', devPort)}; at ${lan} ${await refused(lan, devPort)}`, (await refused(lan, devPort)) === 'ECONNREFUSED' && (await refused('127.0.0.1', devPort)) === 'accepted')

// In Chrome: refused without being told, then told by the debugging port to accept certificate errors
const chrome = await launch({ port: 9341 })
try {
  const blank = await chrome.page()
  const refusal = await blank.call('Page.navigate', { url: `https://${lan}:${securePort}/` })
  await blank.close()
  row('Chrome refuses the address untold', `Page.navigate: ${refusal.errorText ?? 'loaded'}`, Boolean(refusal.errorText))
  await chrome.send('Security.setIgnoreCertificateErrors', { ignore: true })
  for (const flag of ['', '&webgl']) {
    const one = await play(chrome, `https://${lan}:${securePort}/${pilot}${flag}`)
    const backend = flag ? 'webgl' : 'webgpu'
    row(`Greenwood's pilot, seed 1, at https://${lan}:${securePort}/${flag ? ' with &webgl' : ''}`, said(one), one.secure === true && one.backend === backend && sameResult(one.result) && one.failed.length === 0 && one.noisy.length === 0 && one.socket)
  }
} finally {
  await chrome.close()
}
// By the .local name, which headless Chrome on this Mac does not resolve, its lookup never returning, though
// Node and curl resolve it: Chrome is told the name's address, and the request still carries the name as its
// host and its server name, which are what Vite and the certificate are read by
const named = await launch({ port: 9341, flags: [`--host-resolver-rules=MAP ${local} ${lan}`] })
try {
  await named.send('Security.setIgnoreCertificateErrors', { ignore: true })
  const one = await play(named, `https://${local}:${securePort}/${pilot}`)
  row(`Greenwood's pilot, seed 1, at https://${local}:${securePort}/, its name mapped to ${lan}`, said(one), one.secure === true && one.backend === 'webgpu' && sameResult(one.result) && one.failed.length === 0 && one.noisy.length === 0 && one.socket)
} finally {
  await named.close()
}

// Stopped by an interrupt
const firstPid = first.child.pid
const firstCode = await first.stop('SIGINT')
await sleep(300)
row('stopped by an interrupt, nothing of it listens', `exit ${firstCode}; listening on ${securePort}: ${listening(securePort).length}, on ${devPort}: ${listening(devPort).length}; its children ${children(firstPid).length}; Vite on ${devPort}: ${vites(devPort).length}`, firstCode === 0 && listening(securePort).length === 0 && listening(devPort).length === 0 && vites(devPort).length === 0)

// A second run keeps the certificate; stopped by a termination
const second = secure()
await second.ready()
const secondPrint = fingerprint()
row('a second run keeps the certificate', `${second.output().includes('The certificate: kept') ? 'kept' : 'not kept'}; ${firstPrint.slice(0, 23)}… then ${secondPrint.slice(0, 23)}…`, secondPrint === firstPrint && second.output().includes('The certificate: kept'))
const secondCode = await second.stop('SIGTERM')
await sleep(300)
row('stopped by a termination, nothing of it listens', `exit ${secondCode}; listening on ${securePort}: ${listening(securePort).length}, on ${devPort}: ${listening(devPort).length}; Vite on ${devPort}: ${vites(devPort).length}`, secondCode === 0 && listening(securePort).length === 0 && listening(devPort).length === 0 && vites(devPort).length === 0)

// Ports taken: each in turn held by a server of this check's own
for (const [port, host] of [[securePort, undefined], [devPort, '127.0.0.1']]) {
  const holder = createServer()
  await new Promise((done) => holder.listen({ port, host }, done))
  const run = secure()
  const code = await run.exited
  const others = [securePort, devPort].filter((other) => other !== port)
  row(`with port ${port} taken${host ? ` at ${host}` : ''}, it says so and starts nothing`, `exit ${code}; said "${run.output().trim()}"; listening on ${others.join(', ')}: ${others.map((other) => listening(other).length).join(', ')}; Vite on ${devPort}: ${vites(devPort).length}; certificate ${fingerprint() === firstPrint ? 'untouched' : 'changed'}`, code === 1 && run.output().includes(`Port ${port}`) && run.output().includes('Nothing was started.') && others.every((other) => listening(other).length === 0) && vites(devPort).length === 0)
  await new Promise((done) => holder.close(done))
}

// One made for another address is made again, and then again for the Mac's own
const other = secure('--address', '10.9.8.7')
await other.ready()
const otherPrint = fingerprint()
const otherNames = names()
await other.stop('SIGTERM')
const back = secure()
await back.ready()
const backPrint = fingerprint()
row('a certificate for another address is made again', `with --address 10.9.8.7: ${/The certificate: [^;]*/.exec(other.output())?.[0]}, names ${otherNames}; then plain: ${/The certificate: [^;]*/.exec(back.output())?.[0]}, names ${names()}`, otherPrint !== firstPrint && otherNames.includes('10.9.8.7') && backPrint !== otherPrint && names().includes(`IP Address:${lan}`))
await back.stop('SIGINT')
await sleep(300)

// Fronting a preview over a build, which the script must not start or stop
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'ignore' })
const preview = spawn('npm', ['run', 'preview', '--', '--port', String(previewPort), '--strictPort'], { cwd: root, detached: true, stdio: 'ignore' })
for (let tries = 0; tries < 300 && listening(previewPort).length === 0; tries++) await sleep(100)
try {
  const front = secure('--front', String(previewPort))
  await front.ready()
  const own = await fetchOne(`http://localhost:${previewPort}/`)
  const through = await fetchOne(`https://${lan}:${securePort}/`)
  const started = children(front.child.pid)
  row('fronting a preview: the same document, with nothing started', `through ${through.status} ${through.bytes} bytes ${through.hash}, the preview's own ${own.status} ${own.bytes} bytes ${own.hash}; the script's children ${started.length}; listening on ${devPort}: ${listening(devPort).length}; the script listens at ${listening(securePort).join('; ')}`, through.status === 200 && through.hash === own.hash && started.length === 0 && listening(devPort).length === 0)
  const browser = await launch({ port: 9341 })
  try {
    await browser.send('Security.setIgnoreCertificateErrors', { ignore: true })
    const one = await play(browser, `https://${lan}:${securePort}/${pilot}`)
    row(`fronting a preview: Greenwood's pilot, seed 1, at https://${lan}:${securePort}/`, said({ ...one, socket: undefined }), one.secure === true && sameResult(one.result) && one.failed.length === 0 && one.noisy.length === 0)
  } finally {
    await browser.close()
  }
  await front.stop('SIGINT')
  await sleep(300)
  row('fronting: stopped, the preview runs on', `listening on ${securePort}: ${listening(securePort).length}; the preview: ${listening(previewPort).join('; ')}`, listening(securePort).length === 0 && listening(previewPort).length > 0)
} finally {
  try {
    process.kill(-preview.pid, 'SIGTERM')
  } catch {
    // Gone already
  }
}
await sleep(1000)

// Git: the folder ignored, nothing of it shown
const ignored = execFileSync('git', ['check-ignore', '-v', 'checks/certificate/key.pem', 'checks/certificate/cert.pem'], { cwd: root, encoding: 'utf8' }).trim().replace(/\n/g, '; ')
const shown = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root, encoding: 'utf8' }).split('\n').filter((line) => line.includes('certificate'))
row('git ignores the folder and shows nothing of it', `${ignored}; git status lines naming it: ${shown.length}`, ignored.includes('checks/certificate/') && shown.length === 0)
const after5173 = listening(5173)
row('a server on 5173 is as it was', `before: ${before5173.join('; ') || 'none'}; after: ${after5173.join('; ') || 'none'}`, before5173.join() === after5173.join())
row('nothing of these checks listens', `on ${securePort}, ${devPort}, ${previewPort}, 9341: ${[securePort, devPort, previewPort, 9341].map((port) => listening(port).length).join(', ')}`, [securePort, devPort, previewPort, 9341].every((port) => listening(port).length === 0))

console.log(`\n${rows.filter((one) => one.pass).length} of ${rows.length} pass`)
process.exit(rows.every((one) => one.pass) ? 0 : 1)
