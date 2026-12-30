import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('seed-library.mjs', import.meta.url))
const scores = fileURLToPath(new URL('../ui/tests/scores/', import.meta.url))

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

/** Huellas de las partituras de prueba del repositorio, las únicas que se pueden copiar: no tienen derechos. */
const fixtures = new Set(
  readdirSync(scores)
    .filter((name) => /\.(gp|gp3|gp4|gp5|gpx)$/.test(name))
    .map((name) => sha256(readFileSync(join(scores, name)))),
)

function inTemporaryFolder(run) {
  const folder = mkdtempSync(join(tmpdir(), 'seed-library-'))
  try {
    run(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const seed = (args, options) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...options })

const readIndex = (library) => JSON.parse(readFileSync(join(library, 'library.json'), 'utf8'))

test('500 canciones: crea la carpeta que se le indica con un índice que la app entiende', () => {
  inTemporaryFolder((folder) => {
    const library = join(folder, 'library')

    const { status, stderr } = seed([library])

    assert.equal(status, 0, stderr)
    const { version, folders, songs } = readIndex(library)
    assert.equal(version, 1)
    assert.equal(songs.length, 500)
    assert.equal(new Set(songs.map(({ id }) => id)).size, 500)
    assert.equal(new Set(songs.map(({ title }) => title)).size, 500)
    for (const folder of folders) assert.ok(folder.id && folder.name)
    const folderIds = new Set([null, ...folders.map(({ id }) => id)])

    for (const song of songs) {
      assert.match(song.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
      for (const text of [song.fileName, song.extension, song.title, song.artist]) assert.equal(typeof text, 'string')
      assert.ok(song.fileName.endsWith(`.${song.extension}`))
      assert.ok(song.instruments.length > 0)
      for (const instrument of song.instruments) assert.match(instrument, /^(guitar|bass|drums)$/)
      assert.ok(folderIds.has(song.folderId))
      assert.ok(Number.isInteger(song.timesPlayed) && song.timesPlayed >= 0)
      assert.ok(Number.isFinite(song.secondsPlayed) && song.secondsPlayed >= 0)
      assert.ok(song.lastPlayedAt === null || Number.isInteger(song.lastPlayedAt))
      assert.ok(song.lastTrack === null || (Number.isInteger(song.lastTrack) && song.lastTrack >= 0))
    }
  })
})

test('Cada canción tiene su copia, que se puede abrir: coinciden tamaño y SHA-256', () => {
  inTemporaryFolder((library) => {
    const { status, stderr } = seed([library])

    assert.equal(status, 0, stderr)
    const { songs } = readIndex(library)
    assert.equal(readdirSync(join(library, 'songs')).length, 500)
    for (const song of songs) {
      const copy = readFileSync(join(library, 'songs', `${song.id}.${song.extension}`))
      assert.equal(song.size, copy.length)
      assert.equal(song.sha256, sha256(copy))
      assert.ok(fixtures.has(song.sha256), 'la copia no es una partitura de prueba del repositorio')
    }
  })
})

test('Se niega si ya hay library.json, sin tocar nada', () => {
  inTemporaryFolder((library) => {
    writeFileSync(join(library, 'library.json'), 'mi biblioteca')

    const { status, stderr } = seed([library])

    assert.notEqual(status, 0)
    assert.match(stderr, /library\.json/)
    assert.doesNotMatch(stderr, /MODULE_NOT_FOUND/)
    assert.equal(readFileSync(join(library, 'library.json'), 'utf8'), 'mi biblioteca')
    assert.ok(!existsSync(join(library, 'songs')))
  })
})

test('Sin carpeta no hace nada y dice cómo se usa', () => {
  inTemporaryFolder((folder) => {
    const { status, stderr } = seed([], { cwd: folder })

    assert.notEqual(status, 0)
    assert.match(stderr, /seed-library\.mjs </)
    assert.doesNotMatch(stderr, /MODULE_NOT_FOUND/)
    assert.deepEqual(readdirSync(folder), [])
  })
})
