// Instala Trastazo, lo abre, comprueba que la página carga y que recuerda los ajustes, y lo desinstala.
// Con ASIO=ON espera la versión que no se actualiza: sin WinSparkle y sin su menú.
// Uso, solo en un Windows de usar y tirar: node scripts/test-windows-installer.mjs <instalador> <versión> <carpeta para las capturas>
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const [installer, version, captures] = process.argv.slice(2)
const { APPDATA, LOCALAPPDATA } = process.env
const DEBUG_PORT = 9222
const WEBVIEW2 = 'Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
const UNINSTALL = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\{8C0B7E53-5D0B-4B0E-9C39-2F6C6E0B7A41}_is1'

const program = join(LOCALAPPDATA, 'Programs', 'Trastazo', 'Trastazo.exe')
const shortcut = join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Trastazo.lnk')
const settings = join(APPDATA, 'trastazo', 'settings.json')
const webData = join(LOCALAPPDATA, 'trastazo', 'WebView2')
const updates = process.env.ASIO !== 'ON'
const updaterFiles = ['WinSparkle.dll', 'WinSparkle-COPYING.txt', 'WinSparkle-COPYING.expat.txt'].map((name) =>
  join(dirname(program), name),
)
const UPDATER_KEY = 'HKCU\\Software\\trastazo\\Trastazo\\WinSparkle'

const hasUpdaterKey = () => spawnSync('reg', ['query', UPDATER_KEY]).status === 0

function readRegistry(key, value) {
  const { status, stdout } = spawnSync('reg', ['query', key, '/v', value], { encoding: 'utf8' })
  return status === 0 ? stdout.match(/REG_SZ\s+(.*)/)?.[1].trim() : undefined
}

const webView2Version = () =>
  readRegistry(`HKLM\\SOFTWARE\\WOW6432Node\\${WEBVIEW2}`, 'pv') ?? readRegistry(`HKCU\\Software\\${WEBVIEW2}`, 'pv')

const isRunning = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq Trastazo.exe'], { encoding: 'utf8' }).includes('Trastazo.exe')

async function waitFor(what, check, seconds = 60) {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await sleep(500)) {
    const result = await check()
    if (result) return result
  }
  throw new Error(`No ha llegado a tiempo: ${what}`)
}

function removeWebView2() {
  const folder = 'C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application'
  const installed = existsSync(folder) ? readdirSync(folder).find((name) => /^\d+\./.test(name)) : undefined
  if (installed) {
    spawnSync(join(folder, installed, 'Installer', 'setup.exe'), ['--uninstall', '--msedgewebview', '--system-level', '--force-uninstall'])
  }
  return webView2Version() === undefined
}

/** Sin valor si no se puede. */
function openSocket(url) {
  const socket = new WebSocket(url)
  return new Promise((resolve) => Object.assign(socket, { onopen: () => resolve(socket), onerror: () => resolve() }))
}

/** La página de la app, a través de la depuración remota de WebView2. */
async function connect() {
  // Al arrancar, WebView2 cambia de página y puede cortar la conexión: se vuelve a probar.
  const socket = await waitFor('la página', async () => {
    const targets = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`).then((answer) => answer.json(), () => [])
    const target = targets.find(({ type, url }) => type === 'page' && url.includes('juce.backend'))
    return target && openSocket(target.webSocketDebuggerUrl)
  })

  let lastId = 0
  const send = (method, params) =>
    new Promise((resolve) => {
      const id = ++lastId
      const onMessage = ({ data }) => {
        const answer = JSON.parse(data)
        if (answer.id !== id) return
        socket.removeEventListener('message', onMessage)
        resolve(answer.result)
      }
      socket.addEventListener('message', onMessage)
      socket.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression })).result.value
  return { send, evaluate, close: () => socket.close() }
}

async function openApp(capture) {
  // Desde el acceso del menú Inicio, como lo haría cualquiera.
  spawnSync('cmd', ['/c', 'start', '', shortcut])
  const page = await connect().catch((error) => {
    showState()
    throw error
  })
  await waitFor('la pantalla de preparación', () => page.evaluate(`document.querySelector('section.sound') !== null`))
  // La app ha contestado a la página: ha llegado el estado del sonido.
  await waitFor('los avisos de Sonido', () => page.evaluate(`document.querySelector('.sound-notices').textContent !== ''`))
  await sleep(2000)
  assert.ok(isRunning(), 'La app se ha cerrado sola')
  captureScreen(join(captures, capture))
  return page
}

function captureScreen(file) {
  const script = `Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $size = [System.Windows.Forms.SystemInformation]::VirtualScreen
    $image = New-Object System.Drawing.Bitmap $size.Width, $size.Height
    [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($size.Location, [System.Drawing.Point]::Empty, $size.Size)
    $image.Save('${file}')`
  spawnSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit' })
}

/** Para entender un fallo: lo que se ve en la pantalla y los procesos en marcha. */
function showState() {
  captureScreen(join(captures, 'fallo.png'))
  const script = `Get-CimInstance Win32_Process | Where-Object Name -match 'Trastazo|webview2' | Format-List Name, CommandLine`
  spawnSync('powershell', ['-NoProfile', '-Command', script], { stdio: 'inherit' })
}

/** Los menús de la ventana, leídos como lo haría un lector de pantalla. */
function menuNames() {
  const script = `Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $window = [System.Windows.Automation.AutomationElement]::FromHandle((Get-Process Trastazo).MainWindowHandle)
    $menuItem = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::MenuItem)
    $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $menuItem) | ForEach-Object { $_.Current.Name }`
  const { stdout } = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
  return stdout.split(/\r?\n/).filter(Boolean)
}

async function closeApp(page) {
  page.close()
  spawnSync('taskkill', ['/IM', 'Trastazo.exe'])
  await waitFor('que se cierre la app', () => !isRunning())
}

// Así se puede hablar con la página. La variable de entorno equivalente no llega a la app desde el acceso directo.
const DEBUG_KEY = 'SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'
execFileSync('reg', ['add', `HKLM\\${DEBUG_KEY}`, '/v', 'Trastazo.exe', '/d', `--remote-debugging-port=${DEBUG_PORT}`, '/f'])

const hadNoWebView2 = removeWebView2()
console.log(hadNoWebView2 ? 'WebView2 quitado, para probar su instalación.' : `::warning::No se ha podido quitar WebView2 ${webView2Version()}.`)

execFileSync(installer, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { stdio: 'inherit' })
assert.ok(existsSync(program), 'Falta el programa')
assert.ok(existsSync(shortcut), 'Falta el acceso del menú Inicio')
assert.equal(readRegistry(UNINSTALL, 'DisplayVersion'), version)
assert.ok(webView2Version(), 'Falta WebView2')
for (const file of updaterFiles) assert.equal(existsSync(file), updates, `${updates ? 'Falta' : 'Sobra'} ${file}`)
// Una instalación silenciosa sin /RELAUNCH no la abre.
await sleep(3000)
assert.ok(!isRunning(), 'El instalador ha abierto la app')
console.log(`Instalado, con WebView2 ${webView2Version()}.`)

let page = await openApp('primera-vez.png')
console.log(await page.evaluate('document.body.innerText'))
const menus = await waitFor('los menús de la ventana', () => {
  const names = menuNames()
  return names.includes('Medidas') && names
})
assert.equal(menus.includes('Trastazo'), updates, `Menús: ${menus.join()}`)
assert.equal(hasUpdaterKey(), updates, `${updates ? 'Falta' : 'Sobra'} ${UPDATER_KEY}`)
const send = (command) => page.evaluate(`window.__JUCE__.backend.emitEvent('soundCommand', ${JSON.stringify(command)})`)
await send({ type: 'setVolume', volume: 80 })
await send({ type: 'setTracksPanelOpen', open: false })
await sleep(1500)
await closeApp(page)
assert.ok(existsSync(webData), 'Los datos de WebView2 no están en su carpeta')

page = await openApp('segunda-vez.png')
assert.match(await page.evaluate(`[...document.querySelectorAll('.sound input[type=range]')].map((control) => control.value).join()`), /\b80\b/)
await closeApp(page)
const { volume, tracksPanelOpen } = JSON.parse(readFileSync(settings, 'utf8'))
assert.deepEqual({ volume, tracksPanelOpen }, { volume: 80, tracksPanelOpen: false })
console.log('Se abre y recuerda los ajustes.')

execFileSync(readRegistry(UNINSTALL, 'UninstallString').replaceAll('"', ''), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'])
await waitFor('que se desinstale', () => !existsSync(program) && !existsSync(shortcut) && !readRegistry(UNINSTALL, 'DisplayVersion'))
assert.ok(!existsSync(webData), 'Quedan los datos de WebView2')
for (const file of updaterFiles) assert.ok(!existsSync(file), `Queda ${file}`)
assert.ok(!hasUpdaterKey(), `Queda ${UPDATER_KEY}`)
assert.ok(existsSync(settings), 'Se han perdido los ajustes')
writeFileSync(join(captures, 'ok.txt'), 'ok')
console.log('Desinstalado.')
