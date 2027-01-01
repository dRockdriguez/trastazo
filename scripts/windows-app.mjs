// Lo que comparten las pruebas que instalan y abren Trastazo en Windows.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const { APPDATA, LOCALAPPDATA } = process.env
const DEBUG_PORT = 9222
export const UNINSTALL = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{8C0B7E53-5D0B-4B0E-9C39-2F6C6E0B7A41}_is1'

export const program = join(LOCALAPPDATA ?? '', 'Programs', 'Trastazo', 'Trastazo.exe')
export const shortcut = join(APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Trastazo.lnk')
export const settings = join(APPDATA ?? '', 'trastazo', 'settings.json')

// Ninguna orden puede dejar la prueba colgada.
const TIMEOUT = 60_000

export function readRegistry(key, value) {
  const { status, stdout } = spawnSync('reg', ['query', key, '/v', value], { encoding: 'utf8', timeout: TIMEOUT })
  return status === 0 ? stdout.match(/REG_SZ\s+(.*)/)?.[1].trim() : undefined
}

export const isRunning = () =>
  execFileSync('tasklist', ['/FI', 'IMAGENAME eq Trastazo.exe'], { encoding: 'utf8', timeout: TIMEOUT }).includes('Trastazo.exe')

export async function waitFor(what, check, seconds = 60) {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await sleep(500)) {
    const result = await check()
    if (result) return result
  }
  throw new Error(`No ha llegado a tiempo: ${what}`)
}

/** Sin valor si no se puede. */
function openSocket(url) {
  const socket = new WebSocket(url)
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 10_000)
    const done = (result) => {
      clearTimeout(timer)
      resolve(result)
    }
    Object.assign(socket, { onopen: () => done(socket), onerror: () => done() })
  })
}

// Así se puede hablar con la página. La variable de entorno equivalente no llega a la app desde el acceso directo.
export function enableDebugging() {
  const key = 'SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'
  execFileSync('reg', ['add', `HKLM\\${key}`, '/v', 'Trastazo.exe', '/d', `--remote-debugging-port=${DEBUG_PORT}`, '/f'], {
    timeout: TIMEOUT,
  })
}

/** La página de la app, a través de la depuración remota de WebView2. */
export async function connect() {
  // Al arrancar, WebView2 cambia de página y puede cortar la conexión: se vuelve a probar.
  const socket = await waitFor('la página', async () => {
    const targets = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`, { signal: AbortSignal.timeout(5000) }).then(
      (answer) => answer.json(),
      () => [],
    )
    const target = targets.find(({ type, url }) => type === 'page' && url.includes('juce.backend'))
    return target && openSocket(target.webSocketDebuggerUrl)
  })

  let lastId = 0
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++lastId
      const timer = setTimeout(() => reject(new Error(`La página no contesta a ${method}`)), TIMEOUT)
      const onMessage = ({ data }) => {
        const answer = JSON.parse(data)
        if (answer.id !== id) return
        clearTimeout(timer)
        socket.removeEventListener('message', onMessage)
        resolve(answer.result)
      }
      socket.addEventListener('message', onMessage)
      socket.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression })).result.value
  return { send, evaluate, close: () => socket.close() }
}

/** Espera a que la app ya abierta enseñe su página y le haya contestado. */
export async function connectToApp(captures) {
  const page = await connect().catch((error) => {
    showState(captures)
    throw error
  })
  await waitFor('la pantalla de preparación', () => page.evaluate(`document.querySelector('section.sound') !== null`))
  // La app ha contestado a la página: ha llegado el estado del sonido.
  await waitFor('los avisos de Sonido', () => page.evaluate(`document.querySelector('.sound-notices').textContent !== ''`))
  await sleep(2000)
  assert.ok(isRunning(), 'La app se ha cerrado sola')
  return page
}

export async function openApp(captures, capture) {
  // Desde el acceso del menú Inicio, como lo haría cualquiera.
  spawnSync('cmd', ['/c', 'start', '', shortcut], { timeout: TIMEOUT })
  const page = await connectToApp(captures)
  captureScreen(join(captures, capture))
  return page
}

export function captureScreen(file) {
  const script = `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $size = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $image = New-Object System.Drawing.Bitmap $size.Width, $size.Height
    [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($size.Location, [System.Drawing.Point]::Empty, $size.Size)
    $image.Save('${file}')`
  spawnSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit', timeout: TIMEOUT })
}

/** Para entender un fallo: lo que se ve en la pantalla y los procesos en marcha. */
export function showState(captures) {
  captureScreen(join(captures, 'fallo.png'))
  const script = `Get-CimInstance Win32_Process | Where-Object Name -match 'Trastazo|webview2' | Format-List Name, CommandLine`
  spawnSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit', timeout: TIMEOUT })
}

/** Los menús de la ventana, leídos como lo haría un lector de pantalla. */
export function menuNames() {
  const script = `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $window = [System.Windows.Automation.AutomationElement]::FromHandle((Get-Process Trastazo).MainWindowHandle)
    $menuItem = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
    $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $menuItem) | ForEach-Object { $_.Current.Name }`
  const { stdout } = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8', timeout: TIMEOUT })
  return (stdout ?? '').split(/\r?\n/).filter(Boolean)
}

export async function closeApp(page) {
  page.close()
  spawnSync('taskkill', ['/IM', 'Trastazo.exe'], { timeout: TIMEOUT })
  await waitFor('que se cierre la app', () => !isRunning())
}
