import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('publish-installer.sh', import.meta.url))

// Imita lo que hace GitHub con una sola versión. `assets` es null mientras la versión no existe.
const fakeGh = `#!${process.execPath}
const { readFileSync, writeFileSync } = require('node:fs')
const { basename } = require('node:path')
const args = process.argv.slice(2)
const github = JSON.parse(readFileSync(process.env.FAKE_GITHUB, 'utf8'))
const finish = (error) => {
  writeFileSync(process.env.FAKE_GITHUB, JSON.stringify(github))
  if (error) console.error(error)
  process.exit(error ? 1 : 0)
}
github.calls.push(args)
const command = args.slice(0, 2).join(' ')
if (command === 'release view') finish(github.assets ? '' : 'release not found')
if (command === 'release create') {
  if (github.assets) finish('a release with the same tag name already exists')
  if (github.onCreate === 'fail') finish('HTTP 403')
  github.assets = []
  finish(github.onCreate === 'race' ? 'a release with the same tag name already exists' : '')
}
if (command === 'release upload') {
  if (!github.assets) finish('release not found')
  if (github.onUpload === 'fail') finish('HTTP 500')
  const name = basename(args[3])
  if (github.assets.includes(name) && !args.includes('--clobber')) finish('asset under the same name already exists')
  github.assets = [...new Set([...github.assets, name])]
  finish()
}
finish('El gh falso no conoce: ' + args.join(' '))
`

function publish(t, { assets = null, onCreate, onUpload } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'publish-installer-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const state = join(folder, 'github.json')
  writeFileSync(state, JSON.stringify({ assets, onCreate, onUpload, calls: [] }))
  writeFileSync(join(folder, 'gh'), fakeGh, { mode: 0o755 })
  writeFileSync(join(folder, 'Trastazo.dmg'), '')

  const { status, stderr } = spawnSync('bash', [script, 'v0.2.0', 'Trastazo.dmg'], {
    cwd: folder,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}${delimiter}${process.env.PATH}`, FAKE_GITHUB: state },
    timeout: 10_000,
  })
  const github = JSON.parse(readFileSync(state, 'utf8'))
  const callsTo = (command) => github.calls.filter((args) => args[0] === 'release' && args[1] === command)
  return { status, stderr, assets: github.assets, creates: callsTo('create'), uploads: callsTo('upload') }
}

test('Si la versión no existe, la crea y sube el instalador', (t) => {
  const { status, stderr, assets, creates, uploads } = publish(t)
  assert.equal(status, 0, stderr)
  assert.equal(creates.length, 1)
  const [create] = creates
  assert.equal(create[2], 'v0.2.0')
  assert.ok(create.includes('--verify-tag'))
  assert.equal(create[create.indexOf('--title') + 1], 'Trastazo 0.2.0')
  assert.ok(create.includes('--generate-notes'))
  assert.deepEqual(uploads, [['release', 'upload', 'v0.2.0', 'Trastazo.dmg', '--clobber']])
  assert.deepEqual(assets, ['Trastazo.dmg'])
})

test('Si la versión ya existe, solo sube el instalador y conserva el otro', (t) => {
  const { status, stderr, assets, creates } = publish(t, { assets: ['Trastazo-Setup.exe'] })
  assert.equal(status, 0, stderr)
  assert.deepEqual(creates, [])
  assert.deepEqual(assets, ['Trastazo-Setup.exe', 'Trastazo.dmg'])
})

test('Al repetirlo, sustituye el instalador', (t) => {
  const { status, stderr, assets, uploads } = publish(t, { assets: ['Trastazo.dmg'] })
  assert.equal(status, 0, stderr)
  assert.equal(uploads.length, 1)
  assert.deepEqual(assets, ['Trastazo.dmg'])
})

test('Los dos a la vez: si el otro sistema crea la versión entre medias, sigue y sube el instalador', (t) => {
  const { status, stderr, assets, creates } = publish(t, { onCreate: 'race' })
  assert.equal(status, 0, stderr)
  assert.equal(creates.length, 1)
  assert.deepEqual(assets, ['Trastazo.dmg'])
})

test('Si no se puede crear la versión, falla y no sube nada', (t) => {
  const { status, creates, uploads } = publish(t, { onCreate: 'fail' })
  assert.equal(creates.length, 1)
  assert.notEqual(status, 0)
  assert.deepEqual(uploads, [])
})

test('Si falla la subida, falla', (t) => {
  const { status, uploads } = publish(t, { assets: [], onUpload: 'fail' })
  assert.ok(uploads.length > 0)
  assert.notEqual(status, 0)
})
