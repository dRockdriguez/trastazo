// Instala Trastazo, lo abre, comprueba que la página carga y que recuerda los ajustes, y lo desinstala.
// Con ASIO=ON espera la versión que no se actualiza: sin WinSparkle y sin su menú.
// Uso, solo en un Windows de usar y tirar: node scripts/test-windows-installer.mjs <instalador> <versión> <carpeta para las capturas>
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  closeApp,
  enableDebugging,
  isRunning,
  menuNames,
  openApp,
  program,
  readRegistry,
  settings,
  shortcut,
  UNINSTALL,
  waitFor,
} from './windows-app.mjs'

const [installer, version, captures] = process.argv.slice(2)
const { LOCALAPPDATA } = process.env
const WEBVIEW2 = 'Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'

const webData = join(LOCALAPPDATA, 'trastazo', 'WebView2')
const updates = process.env.ASIO !== 'ON'
const updaterFiles = ['WinSparkle.dll', 'WinSparkle-COPYING.txt', 'WinSparkle-COPYING.expat.txt'].map((name) =>
  join(dirname(program), name),
)
const UPDATER_KEY = 'HKCU\\Software\\trastazo\\Trastazo\\WinSparkle'

const hasUpdaterKey = () => spawnSync('reg', ['query', UPDATER_KEY]).status === 0

const webView2Version = () =>
  readRegistry(`HKLM\\SOFTWARE\\WOW6432Node\\${WEBVIEW2}`, 'pv') ?? readRegistry(`HKCU\\Software\\${WEBVIEW2}`, 'pv')

function removeWebView2() {
  const folder = 'C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application'
  const installed = existsSync(folder) ? readdirSync(folder).find((name) => /^\d+\./.test(name)) : undefined
  if (installed) {
    spawnSync(join(folder, installed, 'Installer', 'setup.exe'), ['--uninstall', '--msedgewebview', '--system-level', '--force-uninstall'])
  }
  return webView2Version() === undefined
}

enableDebugging()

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

let page = await openApp(captures, 'primera-vez.png')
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

page = await openApp(captures, 'segunda-vez.png')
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
