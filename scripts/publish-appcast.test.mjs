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
const download = (tag, name = 'Trastazo.dmg') => `https://github.com/dRockdriguez/trastazo/releases/download/${tag}/${name}`
const dmg = 'Trastazo.dmg'
const setup = 'Trastazo-Setup.exe'
const feeds = { [dmg]: 'appcast.xml', [setup]: 'appcast-windows.xml' }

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
  if (args[0] === 'api' && args[1] === 'markdown') {
    const { text } = JSON.parse(readFileSync(option('--input') === '-' ? 0 : option('--input'), 'utf8'))
    return finish('', '<div>' + text + '</div>\\n')
  }
  const release = github.releases[tag]
  if (command === 'view') {
    if (github.onView === 'fail') return finish('HTTP 502')
    return release ? finish('', JSON.stringify(release)) : finish('release not found')
  }
  if (command === 'create') {
    if (github.onCreate === 'fail') return finish('HTTP 403')
    if (github.onCreate?.other) {
      // El otro sistema crea la versión y sube su anuncio entre nuestra consulta y nuestra creación.
      github.releases[tag] = { isDraft: false, isPrerelease: true, body: '', assets: [{ name: github.onCreate.other }] }
      github.files[tag + '/' + github.onCreate.other] = 'el del otro'
      return finish('a release with the same tag name already exists')
    }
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
  for (const name of [dmg, setup]) writeFileSync(join(folder, name), installer)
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
  const uploaded = (tag) =>
    [dmg, setup].map((name) => ({ name, state: 'uploaded', size: installer.length, url: download(tag, name) }))
  const release = (tag, { body = '- Algo nuevo', isDraft = false, isPrerelease = false, assets } = {}) => {
    update((github) => (github.releases[tag] = { isDraft, isPrerelease, body, assets: assets ?? uploaded(tag) }))
  }
  const signature = (privateKey = app.privateKey, content = installer) => {
    for (const name of [dmg, setup]) {
      writeFileSync(join(folder, `${name}.sig`), `${sign(null, content, privateKey).toString('base64')}\n`)
    }
  }

  const publish = (tag, name = dmg) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, tag, name, `${name}.sig`], {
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
    appcast: (name = dmg) => read().files[`appcast/${feeds[name]}`],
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

test('El anuncio de Mac es exactamente este', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')
  const signed = readFileSync(join(github.folder, 'Trastazo.dmg.sig'), 'utf8').trim()

  const { status, stderr } = github.publish('v0.3.0')

  assert.equal(status, 0, stderr)
  assert.equal(
    github.appcast(),
    `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Trastazo</title>
    <item>
      <title>0.3.0</title>
      <sparkle:version>0.3.0</sparkle:version>
      <sparkle:shortVersionString>0.3.0</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>12.0</sparkle:minimumSystemVersion>
      <description sparkle:format="markdown"><![CDATA[- Algo nuevo]]></description>
      <enclosure url="${download('v0.3.0')}" sparkle:edSignature="${signed}" length="${installer.length}" type="application/octet-stream" />
    </item>
  </channel>
</rss>
`,
  )
})

test('Publicar el instalador de Windows lo anuncia en appcast-windows.xml, con las novedades en HTML', (t) => {
  const github = scenario(t)
  github.release('v0.3.0', { body: '## Novedades\n\n- Afinador' })
  const signed = readFileSync(join(github.folder, 'Trastazo-Setup.exe.sig'), 'utf8').trim()

  const { status, stderr } = github.publish('v0.3.0', setup)

  assert.equal(status, 0, stderr)
  assert.equal(github.appcast(), undefined)
  assert.equal(
    github.appcast(setup),
    `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Trastazo</title>
    <item>
      <title>0.3.0</title>
      <sparkle:version>0.3.0</sparkle:version>
      <sparkle:shortVersionString>0.3.0</sparkle:shortVersionString>
      <description><![CDATA[<div>## Novedades

- Afinador</div>
]]></description>
      <enclosure url="${download('v0.3.0', setup)}" sparkle:os="windows-x64" sparkle:edSignature="${signed}" length="${installer.length}" type="application/octet-stream" />
    </item>
  </channel>
</rss>
`,
  )
})

test('Un instalador con un nombre desconocido falla y no anuncia', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')
  writeFileSync(join(github.folder, 'Otro.exe'), installer)
  writeFileSync(join(github.folder, 'Otro.exe.sig'), readFileSync(join(github.folder, 'Trastazo.dmg.sig')))

  const { status, stderr } = github.publish('v0.3.0', 'Otro.exe')

  assert.equal(status, 1)
  assert.match(stderr, /No se anuncia: No se conoce el instalador Otro\.exe/)
  assert.deepEqual(github.github().calls, [])
})

// Deja anunciada la 0.2.0 en los dos sistemas, para comprobar que un intento fallido no toca ninguno.
function announcedBoth(t) {
  const github = scenario(t)
  github.release('v0.2.0', { body: 'La anterior' })
  for (const name of [dmg, setup]) {
    const { status, stderr } = github.publish('v0.2.0', name)
    assert.equal(status, 0, stderr)
  }
  const before = [github.appcast(dmg), github.appcast(setup)]
  const uploads = github.calls('upload').length
  const unchanged = (reason) => {
    assert.deepEqual([github.appcast(dmg), github.appcast(setup)], before, reason)
    assert.equal(github.calls('upload').length, uploads, reason)
  }
  return { ...github, before, unchanged }
}

test('Sin firma, con otra clave o sin el instalador de Windows subido, falla y no anuncia', (t) => {
  const asset = { name: setup, state: 'uploaded', size: installer.length, url: download('v0.3.0', setup) }
  const spoiled = [
    ['sin firma', /Falta la firma del instalador/, (github) => rmSync(join(github.folder, `${setup}.sig`))],
    ['con otra clave', /La firma no corresponde/, (github) => github.signature(keys().privateKey)],
    ...Object.entries({
      'solo con el de Mac': [{ ...asset, name: dmg }],
      'a medio subir': [{ ...asset, state: 'starter' }],
      'con otro tamaño': [{ ...asset, size: 1 }],
    }).map(([reason, assets]) => [
      reason,
      /Trastazo-Setup\.exe no está subido a la versión v0\.3\.0/,
      (github) => github.release('v0.3.0', { assets }),
    ]),
  ]
  for (const [reason, message, spoil] of spoiled) {
    const github = announcedBoth(t)
    github.release('v0.3.0')
    spoil(github)

    const { status, stderr } = github.publish('v0.3.0', setup)

    assert.equal(status, 1, reason)
    assert.match(stderr, message, reason)
    github.unchanged(reason)
  }
})

test('En Windows, un borrador, una versión de prueba o una más vieja no se anuncian', (t) => {
  for (const [tag, mark] of [['v0.3.0', { isDraft: true }], ['v0.3.0', { isPrerelease: true }], ['v0.1.0', {}]]) {
    const github = announcedBoth(t)
    github.release(tag, mark)

    const { status, stderr } = github.publish(tag, setup)

    assert.equal(status, 0, stderr)
    github.unchanged(tag)
  }
})

test('Anunciar un sistema no cambia el anuncio del otro', (t) => {
  for (const [name, other] of [[dmg, setup], [setup, dmg]]) {
    const github = announcedBoth(t)
    github.release('v0.3.0')
    const before = github.appcast(other)

    const { status, stderr } = github.publish('v0.3.0', name)

    assert.equal(status, 0, stderr)
    assert.equal(value(github.appcast(name), 'sparkle:version'), '0.3.0')
    assert.equal(github.appcast(other), before)
  }
})

test('Si GitHub no convierte las novedades, falla y no anuncia', (t) => {
  const github = announcedBoth(t)
  github.release('v0.3.0')
  writeFileSync(join(github.folder, 'gh'), fakeGh.replace("args[1] === 'markdown') {", "args[1] === 'markdown') {\n    return finish('HTTP 500')"), { mode: 0o755 })

  const { status } = github.publish('v0.3.0', setup)

  assert.notEqual(status, 0)
  github.unchanged()
})

test('Las novedades de Windows con caracteres de control o «]]>» no rompen el anuncio', (t) => {
  const github = scenario(t)
  github.release('v0.3.0', { body: 'a ]]> b\u0000\u000b' })

  const { status, stderr } = github.publish('v0.3.0', setup)

  assert.equal(status, 0, stderr)
  assert.equal(notes(github.appcast(setup)), '<div>a ]]> b</div>\n')
})

test('Si los dos crean la versión «appcast» a la vez, se usa la del que se adelanta y se anuncia', (t) => {
  for (const [name, other] of [[dmg, setup], [setup, dmg]]) {
    const github = scenario(t)
    github.release('v0.3.0')
    github.update((state) => (state.onCreate = { other: feeds[other] }))

    const { status, stderr } = github.publish('v0.3.0', name)

    assert.equal(status, 0, stderr)
    assert.equal(value(github.appcast(name), 'sparkle:version'), '0.3.0')
    assert.equal(github.appcast(other), 'el del otro')
    assert.deepEqual(Object.keys(github.github().releases).sort(), ['appcast', 'v0.3.0'])
  }
})

test('Si no se puede crear la versión «appcast» por otra causa, falla sin anunciar', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')
  github.update((state) => (state.onCreate = 'fail'))

  const { status, stderr } = github.publish('v0.3.0')

  assert.notEqual(status, 0)
  assert.match(stderr, /HTTP 403/)
  assert.deepEqual(github.calls('upload'), [])
})

test('El ejemplo que lee la app de Windows tiene la forma del anuncio que se genera', (t) => {
  const github = scenario(t)
  github.release('v0.3.0')
  assert.equal(github.publish('v0.3.0', setup).status, 0)
  // Fuera quedan los valores que cambian en cada publicación.
  const shape = (xml) =>
    xml
      .replace(/<!\[CDATA\[[\s\S]*?\]\]>/, 'NOTES')
      .replace(/(url|sparkle:edSignature|length)="[^"]*"/g, '$1=""')
      .replaceAll('\r\n', '\n')

  const example = readFileSync(new URL('../desktop/protocol/appcast-windows.xml', import.meta.url), 'utf8')

  assert.equal(shape(github.appcast(setup)), shape(example))
})
