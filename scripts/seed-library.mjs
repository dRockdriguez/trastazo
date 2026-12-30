// Crea una biblioteca de prueba de 500 canciones en la carpeta que se le indica.
// Se niega si ya hay library.json, para no pisar la de nadie.
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SONG_COUNT = 500

// Una partitura de prueba del repositorio, sin derechos, con guitarra, bajo y batería.
const score = fileURLToPath(new URL('../ui/tests/scores/quintet.gp', import.meta.url))

function fail(message) {
  console.error(message)
  process.exit(1)
}

const library = process.argv[2]
if (!library) fail('Uso: node scripts/seed-library.mjs <carpeta de la biblioteca>')

const index = join(library, 'library.json')
if (existsSync(index)) fail(`Ya existe ${index}: no se toca.`)

mkdirSync(join(library, 'songs'), { recursive: true })

const content = readFileSync(score)
const sha256 = createHash('sha256').update(content).digest('hex')
const folders = ['Ensayo', 'Directo', 'Por aprender'].map((name) => ({ id: randomUUID(), name }))
const folderIds = [null, ...folders.map(({ id }) => id)]

const songs = Array.from({ length: SONG_COUNT }, (_, position) => {
  const number = String(position + 1).padStart(3, '0')
  const id = randomUUID()
  // Las copias antes que el índice, como al añadir en la app.
  copyFileSync(score, join(library, 'songs', `${id}.gp`))
  // Datos variados, para que se note cada orden. Una de cada cinco no se ha tocado nunca.
  const timesPlayed = position % 5
  return {
    id,
    fileName: `prueba-${number}.gp`,
    extension: 'gp',
    title: `Canción de prueba ${number}`,
    artist: `Artista ${(position % 20) + 1}`,
    instruments: ['guitar', 'bass', 'drums'],
    size: content.length,
    sha256,
    folderId: folderIds[position % folderIds.length],
    timesPlayed,
    secondsPlayed: timesPlayed * 90,
    lastPlayedAt: timesPlayed === 0 ? null : Date.UTC(2026, 0, 1) + position * 3_600_000,
    lastTrack: null,
  }
})

writeFileSync(index, JSON.stringify({ version: 1, folders, songs }, null, 2))
console.log(`Biblioteca de ${SONG_COUNT} canciones en ${library}`)
