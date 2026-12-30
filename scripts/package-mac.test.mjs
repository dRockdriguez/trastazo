import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('package-mac.sh', import.meta.url))

// Falla las primeras veces con el mensaje que se le pida, como macOS, y después crea el instalador.
const fakeHdiutil = `#!/bin/bash
echo intento >> "$FAKE_ATTEMPTS"
if [ "$(wc -l < "$FAKE_ATTEMPTS")" -le "$FAKE_FAILURES" ]; then
  echo "hdiutil: create failed - $FAKE_ERROR" >&2
  exit 1
fi
touch "\${@: -1}"
`

function packageApp({ failures, error }) {
  const folder = mkdtempSync(join(tmpdir(), 'package-mac-'))
  try {
    const app = join(folder, 'Trastazo.app')
    const tools = join(folder, 'tools')
    const attempts = join(folder, 'attempts')
    const installer = join(folder, 'Trastazo.dmg')
    mkdirSync(app)
    mkdirSync(tools)
    writeFileSync(join(tools, 'hdiutil'), fakeHdiutil, { mode: 0o755 })
    for (const tool of ['codesign', 'sleep']) writeFileSync(join(tools, tool), '#!/bin/bash\n', { mode: 0o755 })
    const { status, stderr } = spawnSync('bash', [script, app, installer], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: tools + delimiter + process.env.PATH,
        FAKE_ATTEMPTS: attempts,
        FAKE_FAILURES: String(failures),
        FAKE_ERROR: error,
      },
    })
    return {
      status,
      stderr,
      attempts: readFileSync(attempts, 'utf8').trim().split('\n').length,
      created: existsSync(installer),
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('si macOS dice que el recurso está ocupado, lo vuelve a intentar', () => {
  const { status, attempts, created } = packageApp({ failures: 2, error: 'Resource busy' })
  assert.deepEqual({ status, attempts, created }, { status: 0, attempts: 3, created: true })
})

test('si sigue ocupado tras cinco intentos, falla y dice por qué', () => {
  const { status, stderr, attempts, created } = packageApp({ failures: 99, error: 'Resource busy' })
  assert.deepEqual({ status, attempts, created }, { status: 1, attempts: 5, created: false })
  assert.match(stderr, /Resource busy/)
})

test('con otro error falla a la primera', () => {
  const { status, stderr, attempts } = packageApp({ failures: 99, error: 'No space left on device' })
  assert.deepEqual({ status, attempts }, { status: 1, attempts: 1 })
  assert.match(stderr, /No space left on device/)
})
