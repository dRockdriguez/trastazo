import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('publish-appcast.mjs', import.meta.url))
const installer = Buffer.from('un instalador de mentira')
const download = (tag) => `https://github.com/dRockdriguez/trastazo/releases/download/${tag}/Trastazo.dmg`

function keys() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  // Sparkle guarda la clave pública como sus 32 bytes en base64.
  return { publicKey: Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64'), privateKey }
}

// Imita lo que hace GitHub con sus versiones. El contenido de cada archivo subido va en `files`.
const fakeGh = `#!${process.execPath}
const { readFileSync, writeFileSync } = require('node:fs')
const { basename } = require('node:path')
const args = process.argv.slice(2)
const github = JSON.parse(readFileSync(process.env.FAKE_GITHUB, 'utf8'))
const finish = (error, output = '') => {
  writeFileSync(process.env.FAKE_GITHUB, JSON.stringify(github))
  if (error) console.error(error)
  process.stdout.write(output)
  process.exitCode = error ? 1 : 0
}
const option = (name) => args[args.indexOf(name) + 1]
const run = () => {
  github.calls.push(args)
  const [, command, tag] = args
  const release = github.releases[tag]
  if (command === 'view') {
    if (github.onView === 'fail') return finish('HTTP 502')
    return release ? finish('', JSON.stringify(release)) : finish('release not found')
  }
  if (command === 'create') {
    if (release) return finish('a release with the same tag name already exists')
    github.releases[tag] = { isDraft: false, isPrerelease: args.includes('--prerelease'), body: option('--notes'), assets: [] }
    return finish()
  }
  if (!release) return finish('release not found')
  if (command === 'download') {
    if (github.onDownload === 'fail') return finish('HTTP 500')
    const content = github.files[tag + '/' + option('--pattern')]
    return content === undefined ? finish('no assets match') : finish('', content)
  }
  if (command === 'upload') {
    const name = basename(args[3])
    if (release.assets.some((asset) => asset.name === name) && !args.includes('--clobber')) return finish('already exists')
    github.files[tag + '/' + name] = readFileSync(args[3], 'utf8')
    release.assets = [...release.assets.filter((asset) => asset.name !== name), { name }]
    return finish()
  }
  finish('El gh falso no conoce: ' + args.join(' '))
}
run()
`

// Prepara un GitHub con la versión recién publicada y ejecuta el script como lo hace el workflow.
function scenario(t) {
  const folder = mkdtempSync(join(tmpdir(), 'publish-appcast-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const state = join(folder, 'github.json')
  writeFileSync(join(folder, 'gh'), fakeGh, { mode: 0o755 })
  writeFileSync(join(folder, 'Trastazo.dmg'), installer)
  mkdirSync(join(folder, 'desktop'))
  const app = keys()
  writeFileSync(join(folder, 'desktop', 'sparkle-public-key.txt'), `${app.publicKey}\n`)
  writeFileSync(state, JSON.stringify({ releases: {}, files: {}, calls: [] }))

  const read = () => JSON.parse(readFileSync(state, 'utf8'))
  const update = (change) => {
    const github = read()
    change(github)
    writeFileSync(state, JSON.stringify(github))
  }
  const release = (tag, { body = '- Algo nuevo', isDraft = false, isPrerelease = false, assets } = {}) => {
    const dmg = { name: 'Trastazo.dmg', state: 'uploaded', size: installer.length, url: download(tag) }
    update((github) => (github.releases[tag] = { isDraft, isPrerelease, body, assets: assets ?? [dmg] }))
  }
  const signature = (privateKey = app.privateKey, content = installer) =>
    writeFileSync(join(folder, 'Trastazo.dmg.sig'), `${sign(null, content, privateKey).toString('base64')}\n`)

  const publish = (tag) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, tag, 'Trastazo.dmg', 'Trastazo.dmg.sig'], {
      cwd: folder,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${folder}${delimiter}${process.env.PATH}`,
        FAKE_GITHUB: state,
        GH_REPO: 'dRockdriguez/trastazo',
      },
      timeout: 10_000,
    })
    return { status, stdout, stderr }
  }

  signature()
  return {
    folder,
    release,
    signature,
    publish,
    update,
    calls: (command) => read().calls.filter((args) => args[1] === command),
    appcast: () => read().files['appcast/appcast.xml'],
    github: read,
  }
}

const value = (appcast, tag) => appcast.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1]
const attribute = (appcast, name) => appcast.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
// Las novedades van en CDATA, que se parte si el texto lleva su marca de cierre.
const notes = (appcast) => [...value(appcast, 'description').matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((m) => m[1]).join('')

test('Publicar una versión anuncia número, dirección, firma, tamaño, sistema mínimo y novedades', (t) => {
  const github = scenario(t)
  github.release('appcast', { assets: [] })
  github.release('v0.3.0', { body: '## Novedades\n\n- Afinador' })

  const { status, stderr } = github.publish('v0.3.0')

  assert.equal(status, 0, stderr)
  const appcast = github.appcast()
  assert.equal(value(appcast, 'sparkle:version'), '0.3.0')
  assert.equal(value(appcast, 'sparkle:shortVersionString'), '0.3.0')
  assert.equal(value(appcast, 'sparkle:minimumSystemVersion'), '12.0')
  assert.equal(attribute(appcast, 'url'), download('v0.3.0'))
  assert.equal(attribute(appcast, 'length'), String(installer.length))
  assert.equal(attribute(appcast, 'sparkle:edSignature'), readFileSync(join(github.folder, 'Trastazo.dmg.sig'), 'utf8').trim())
  assert.match(appcast, /<description sparkle:format="markdown">/)
  assert.equal(notes(appcast), '## Novedades\n\n- Afinador')
  assert.equal(appcast.match(/<item>/g).length, 1)
})

test('Si falta la versión «appcast», la crea como de prueba y no como la última', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')

  const { status, stderr } = github.publish('v0.3.0')

  assert.equal(status, 0, stderr)
  const [create, ...more] = github.calls('create')
  assert.deepEqual(more, [])
  assert.equal(create[2], 'appcast')
  assert.ok(create.includes('--prerelease'))
  assert.ok(create.includes('--latest=false'))
  assert.equal(value(github.appcast(), 'sparkle:version'), '0.3.0')
})

test('Si no se puede consultar la versión «appcast», falla sin crearla ni anunciar', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')
  github.release('appcast', { assets: [] })
  // Solo falla la consulta del anuncio; la de la versión publicada responde.
  writeFileSync(
    join(github.folder, 'gh'),
    fakeGh.replace("github.onView === 'fail'", "github.onView === 'fail' && tag === 'appcast'"),
    { mode: 0o755 },
  )
  github.update((state) => (state.onView = 'fail'))

  const { status } = github.publish('v0.3.0')

  assert.notEqual(status, 0)
  assert.deepEqual(github.calls('create'), [])
  assert.deepEqual(github.calls('upload'), [])
})

// Deja anunciada la 0.2.0, para comprobar que un intento fallido no la toca.
function announced(t) {
  const github = scenario(t)
  github.release('v0.2.0', { body: 'La anterior' })
  const { status, stderr } = github.publish('v0.2.0')
  assert.equal(status, 0, stderr)
  const before = github.appcast()
  const uploads = github.calls('upload').length
  const unchanged = () => {
    assert.equal(github.appcast(), before)
    assert.equal(github.calls('upload').length, uploads)
  }
  return { ...github, unchanged }
}

test('Sin la firma del instalador, falla y no anuncia', (t) => {
  for (const spoil of [(file) => rmSync(file), (file) => writeFileSync(file, '\n')]) {
    const github = announced(t)
    github.release('v0.3.0')
    spoil(join(github.folder, 'Trastazo.dmg.sig'))

    const { status, stderr } = github.publish('v0.3.0')

    assert.equal(status, 1)
    assert.match(stderr, /Falta la firma del instalador/)
    github.unchanged()
  }
})

test('Si la firma no corresponde a la clave pública de la app, falla y no anuncia', (t) => {
  const spoiled = {
    'firmado con otra clave': (github) => github.signature(keys().privateKey),
    'cambiado después de firmarlo': (github) => writeFileSync(join(github.folder, 'Trastazo.dmg'), 'Un instalador de mentira'),
  }
  for (const [reason, spoil] of Object.entries(spoiled)) {
    const github = announced(t)
    github.release('v0.3.0')
    spoil(github)

    const { status, stderr } = github.publish('v0.3.0')

    assert.equal(status, 1, reason)
    assert.match(stderr, /La firma no corresponde a la clave pública de la app/, reason)
    github.unchanged()
  }
})

test('Si el instalador de Mac no está subido, falla y no anuncia', (t) => {
  const dmg = { name: 'Trastazo.dmg', state: 'uploaded', size: installer.length, url: download('v0.3.0') }
  const missing = {
    'sin ningún instalador': [],
    'solo con el de Windows': [{ ...dmg, name: 'Trastazo-Setup.exe' }],
    'a medio subir': [{ ...dmg, state: 'starter' }],
    'con otro tamaño que el firmado': [{ ...dmg, size: 1 }],
  }
  for (const [reason, assets] of Object.entries(missing)) {
    const github = announced(t)
    github.release('v0.3.0', { assets })

    const { status, stderr } = github.publish('v0.3.0')

    assert.equal(status, 1, reason)
    assert.match(stderr, /Trastazo\.dmg no está subido a la versión v0\.3\.0/, reason)
    github.unchanged()
  }
})

test('Un borrador o una versión de prueba no se anuncian, y no es un fallo', (t) => {
  for (const mark of [{ isDraft: true }, { isPrerelease: true }]) {
    const github = announced(t)
    github.release('v0.3.0', mark)

    const { status, stdout, stderr } = github.publish('v0.3.0')

    assert.equal(status, 0, stderr)
    assert.match(stdout, /v0\.3\.0 es un borrador o una versión de prueba/)
    github.unchanged()
  }
})

test('Una versión más vieja que la anunciada no la sustituye, y no es un fallo', (t) => {
  const github = scenario(t)
  github.release('v0.10.0')
  github.release('v0.9.1')
  assert.equal(github.publish('v0.10.0').status, 0)
  const before = github.appcast()

  const { status, stdout, stderr } = github.publish('v0.9.1')

  assert.equal(status, 0, stderr)
  assert.match(stdout, /ya está anunciada la 0\.10\.0/)
  assert.equal(github.appcast(), before)
  assert.equal(github.calls('upload').length, 1)
})

test('Una versión más nueva sustituye a la anunciada', (t) => {
  const github = announced(t)
  github.release('v0.10.0')

  const { status, stderr } = github.publish('v0.10.0')

  assert.equal(status, 0, stderr)
  assert.equal(value(github.appcast(), 'sparkle:version'), '0.10.0')
})

test('Repetir la publicación de la anunciada la sustituye', (t) => {
  const github = announced(t)
  github.release('v0.2.0', { body: 'Con las novedades corregidas' })

  const { status, stderr } = github.publish('v0.2.0')

  assert.equal(status, 0, stderr)
  assert.equal(notes(github.appcast()), 'Con las novedades corregidas')
  assert.equal(github.appcast().match(/<item>/g).length, 1)
})

test('Si no se puede leer el anuncio anterior, falla y lo deja como está', (t) => {
  for (const spoil of [(state) => (state.onDownload = 'fail'), (state) => (state.files['appcast/appcast.xml'] = 'roto')]) {
    const github = announced(t)
    github.release('v0.3.0')
    github.update(spoil)
    const before = github.appcast()

    const { status } = github.publish('v0.3.0')

    assert.equal(status, 1)
    assert.equal(github.appcast(), before)
    assert.equal(github.calls('upload').length, 1)
  }
})

test('Las novedades con caracteres especiales llegan tal cual', (t) => {
  const github = scenario(t)
  const body = 'Afinación <en directo> & «más»\r\n\r\n- `a ]]> b`\r\n- ñ 🎸'
  github.release('v0.3.0', { body: `${body}\u0000\u000b` })

  const { status, stderr } = github.publish('v0.3.0')

  assert.equal(status, 0, stderr)
  assert.equal(notes(github.appcast()), body)
})
