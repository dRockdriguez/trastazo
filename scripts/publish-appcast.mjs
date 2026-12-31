// Anuncia a las apps la versión recién publicada, en la versión fija «appcast» de GitHub.
// Uso, desde la raíz del repositorio: node scripts/publish-appcast.mjs <etiqueta> <instalador> <firma>
// El nombre del instalador dice el sistema: Trastazo.dmg (Mac) o Trastazo-Setup.exe (Windows).
import { execFileSync } from 'node:child_process'
import { createPublicKey, verify } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

// Cada sistema tiene su anuncio: ninguno lee ni escribe el del otro.
const systems = {
  'Trastazo.dmg': {
    feed: 'appcast.xml',
    versionTags: (version) => `      <sparkle:shortVersionString>${version}</sparkle:shortVersionString>
      <sparkle:minimumSystemVersion>12.0</sparkle:minimumSystemVersion>`,
    descriptionAttributes: ' sparkle:format="markdown"',
    enclosureAttributes: '',
    description: (notes) => notes,
  },
  'Trastazo-Setup.exe': {
    feed: 'appcast-windows.xml',
    versionTags: (version) => `      <sparkle:shortVersionString>${version}</sparkle:shortVersionString>`,
    descriptionAttributes: '',
    enclosureAttributes: ' sparkle:os="windows-x64"',
    // WinSparkle enseña la descripción como HTML.
    description: (notes) => markdownToHtml(notes),
  },
}

class Failure extends Error {}

function readSignature(file) {
  const signature = existsSync(file) ? readFileSync(file, 'utf8').trim() : ''
  if (!signature) throw new Failure('Falta la firma del instalador.')
  return signature
}

// La misma clave que lleva la app: si no sirve para comprobar la firma, la app rechazaría el instalador.
function checkSignature(installer, signature) {
  const bytes = Buffer.from(readFileSync('desktop/sparkle-public-key.txt', 'utf8').trim(), 'base64')
  const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: bytes.toString('base64url') }, format: 'jwk' })
  if (!verify(null, readFileSync(installer), key, Buffer.from(signature, 'base64'))) {
    throw new Failure('La firma no corresponde a la clave pública de la app.')
  }
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// Por la entrada estándar, para que unas novedades largas no choquen con el límite de los argumentos.
const markdownToHtml = (text) =>
  execFileSync('gh', ['api', 'markdown', '--input', '-'], { encoding: 'utf8', input: JSON.stringify({ text }) })

// La versión que guarda los anuncios. Va como de prueba para que nunca sea la última.
function appcastRelease() {
  const view = () => JSON.parse(gh('release', 'view', 'appcast', '--json', 'assets'))
  try {
    return view()
  } catch (error) {
    if (!error.stderr?.includes('release not found')) throw error
  }
  const notes = 'Aquí van los anuncios que leen las apps para actualizarse. No la borres.'
  try {
    gh('release', 'create', 'appcast', '--prerelease', '--latest=false', '--title', 'Anuncio de versiones', '--notes', notes)
    return { assets: [] }
  } catch (createError) {
    // El otro sistema publica a la vez: si se ha adelantado, se usa la suya.
    try {
      return view()
    } catch {
      throw createError
    }
  }
}

// El número que ya está anunciado, o undefined si todavía no hay anuncio.
function announcedVersion({ assets }, feed) {
  if (!assets.some(({ name }) => name === feed)) return undefined
  let content
  try {
    content = gh('release', 'download', 'appcast', '--pattern', feed, '--output', '-')
  } catch {
    throw new Failure('No se ha podido leer el anuncio anterior.')
  }
  const version = content.match(/<sparkle:version>([\d.]+)<\/sparkle:version>/)?.[1]
  if (!version) throw new Failure('No se entiende el anuncio anterior.')
  return version
}

const isOlder = (version, than) => version.localeCompare(than, 'en', { numeric: true }) < 0

function appcast(system, { version, url, signature, length, notes }) {
  // XML no admite los caracteres de control, y un «]]>» cerraría el bloque antes de tiempo.
  const clean = notes.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
  const cdata = system.description(clean).replaceAll(']]>', ']]]]><![CDATA[>')
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle">
  <channel>
    <title>Trastazo</title>
    <item>
      <title>${version}</title>
      <sparkle:version>${version}</sparkle:version>
${system.versionTags(version)}
      <description${system.descriptionAttributes}><![CDATA[${cdata}]]></description>
      <enclosure url="${url}"${system.enclosureAttributes} sparkle:edSignature="${signature}" length="${length}" type="application/octet-stream" />
    </item>
  </channel>
</rss>
`
}

function main([tag, installer, signatureFile]) {
  const name = basename(installer)
  const system = systems[name]
  if (!system) throw new Failure(`No se conoce el instalador ${name}.`)
  const signature = readSignature(signatureFile)
  checkSignature(installer, signature)
  const release = JSON.parse(gh('release', 'view', tag, '--json', 'isDraft,isPrerelease,body,assets'))
  if (release.isDraft || release.isPrerelease) {
    console.log(`No se anuncia: ${tag} es un borrador o una versión de prueba.`)
    return
  }
  const asset = release.assets.find((candidate) => candidate.name === name)
  if (asset?.state !== 'uploaded' || asset.size !== statSync(installer).size) {
    throw new Failure(`${name} no está subido a la versión ${tag}.`)
  }
  const version = tag.slice(1)
  const announced = announcedVersion(appcastRelease(), system.feed)
  if (announced && isOlder(version, announced)) {
    console.log(`No se anuncia ${tag}: ya está anunciada la ${announced}.`)
    return
  }
  const folder = mkdtempSync(join(tmpdir(), 'appcast-'))
  try {
    const file = join(folder, system.feed)
    writeFileSync(
      file,
      appcast(system, { version, url: asset.url, signature, length: asset.size, notes: release.body }),
    )
    gh('release', 'upload', 'appcast', file, '--clobber')
    console.log(`Anunciada la ${version}.`)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

try {
  main(process.argv.slice(2))
} catch (error) {
  if (!(error instanceof Failure)) throw error
  console.error(`::error::No se anuncia: ${error.message}`)
  process.exitCode = 1
}
