// Actualiza de verdad la app de Windows sin ASIO desde un anuncio local, firmado con una clave de usar y tirar.
// Compila dos versiones en desktop/build (la de ahora y la 9.9.9), que no sirven para repartir.
// Uso, solo en un Windows de usar y tirar, desde la raíz y con la app ya compilada:
// node scripts/test-windows-update.mjs <versión> <carpeta para las capturas>
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { generateKeyPairSync, sign } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { isMainThread, Worker, workerData } from 'node:worker_threads'
import {
  captureScreen,
  closeApp,
  connectToApp,
  enableDebugging,
  isRunning,
  openApp,
  program,
  readRegistry,
  settings,
  showState,
  UNINSTALL,
  waitFor,
} from './windows-app.mjs'

const PORT = 8765
const NEXT = '9.9.9'
const FEED = 'appcast-windows.xml'
const INSTALLER = 'Trastazo-Setup.exe'
const SONG = 'Update test song'

// El servidor va en otro hilo: las órdenes síncronas de la prueba no le dejarían contestar.
// Sirve lo que haya en la carpeta; con un archivo «cut», corta el instalador por la mitad.
function serve(folder) {
  createServer((request, response) => {
    const name = request.url.slice(1)
    appendFileSync(join(folder, 'requests.log'), `${name}\n`)
    if (![FEED, INSTALLER].includes(name)) return response.writeHead(404).end()
    const content = readFileSync(join(folder, name))
    response.writeHead(200, { 'Content-Length': content.length })
    if (name === INSTALLER && existsSync(join(folder, 'cut'))) {
      response.write(content.subarray(0, content.length / 2), () => setTimeout(() => response.socket.destroy(), 500))
    } else {
      response.end(content)
    }
  }).listen(PORT, '127.0.0.1')
}

// La ventana de WinSparkle se lee y se pulsa con Win32: UI Automation la encuentra, pero no ve sus controles.
const WIN32 = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

namespace Trastazo {
  public static class Win32 {
    delegate bool Callback(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Callback callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Callback callback, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder text, int max);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr window, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsHungAppWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr window, int index);
    [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr window, uint message, IntPtr first, IntPtr second);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);

    public static IntPtr[] TopWindows(int processId) {
      var found = new List<IntPtr>();
      EnumWindows((window, data) => {
        uint owner;
        GetWindowThreadProcessId(window, out owner);
        if (owner == processId) found.Add(window);
        return true;
      }, IntPtr.Zero);
      return found.ToArray();
    }

    public static IntPtr[] Children(IntPtr parent) {
      var found = new List<IntPtr>();
      EnumChildWindows(parent, (window, data) => { found.Add(window); return true; }, IntPtr.Zero);
      return found.ToArray();
    }

    public static string ClassName(IntPtr window) {
      var text = new StringBuilder(256);
      GetClassNameW(window, text, text.Capacity);
      return text.ToString();
    }

    public static string Text(IntPtr window) {
      var text = new StringBuilder(4096);
      GetWindowTextW(window, text, text.Capacity);
      return text.ToString();
    }
  }
}
`

/** PowerShell, con UI Automation para los menús y Win32 para la ventana. Devuelve lo que el guion escriba, como JSON. */
function automate(script, seconds = 60) {
  const prelude = `$ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    Add-Type -TypeDefinition @'
${WIN32}
'@
    $Win32 = [Trastazo.Win32]
    $Element = [System.Windows.Automation.AutomationElement]
    $Scope = [System.Windows.Automation.TreeScope]
    function Match($property, $value) { New-Object System.Windows.Automation.PropertyCondition($property, $value) }
    function AppWindows {
      foreach ($process in @(Get-Process Trastazo -ErrorAction SilentlyContinue)) {
        $Element::RootElement.FindAll($Scope::Children, (Match $Element::ProcessIdProperty $process.Id))
      }
    }
    function Controls($parent, $type) { $parent.FindAll($Scope::Descendants, (Match $Element::ControlTypeProperty $type)) }
    function Press($control) { $control.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
    function TopWindows {
      foreach ($process in @(Get-Process Trastazo -ErrorAction SilentlyContinue)) { $Win32::TopWindows($process.Id) }
    }
    function Dialog {
      foreach ($window in @(TopWindows)) {
        if ($Win32::IsWindowVisible($window) -and $Win32::Text($window) -eq 'Actualización de software') { return $window }
      }
      [System.IntPtr]::Zero
    }
    # El texto, sin las marcas «&» de las teclas de acceso.
    function Describe($window) {
      @{
        handle = $window.ToInt64()
        class = $Win32::ClassName($window)
        text = ($Win32::Text($window) -replace '&(.)', '$1' -replace '\\s+', ' ').Trim()
        visible = $Win32::IsWindowVisible($window)
        enabled = $Win32::IsWindowEnabled($window)
        # El tipo de botón, en los últimos bits del estilo: casillas 2, 3, 5 y 6; marco de grupo, 7.
        kind = $Win32::GetWindowLongW($window, -16) -band 0xF
      }
    }
    function VisibleControls($dialog) { $Win32::Children($dialog) | ForEach-Object { Describe $_ } | Where-Object { $_.visible } }
    function Foreground($window) {
      # Con Alt pulsada, Windows deja a otro proceso cambiar la ventana de delante.
      $Win32::keybd_event(0x12, 0, 0, [System.UIntPtr]::Zero)
      $Win32::SetForegroundWindow($window) | Out-Null
      $Win32::keybd_event(0x12, 0, 2, [System.UIntPtr]::Zero)
    }
    function PressButton($name) {
      $dialog = Dialog
      $button = @(VisibleControls $dialog | Where-Object { $_.class -eq 'Button' -and $_.text -eq $name -and $_.enabled })
      if (-not $button) { throw "No está el botón $name" }
      # BM_CLICK puede no hacer nada si la ventana no está activa. Se envía sin esperar respuesta.
      Foreground $dialog
      $Win32::PostMessageW([System.IntPtr]$button[0].handle, 0x00F5, [System.IntPtr]::Zero, [System.IntPtr]::Zero) | Out-Null
    }
  `
  const encoded = Buffer.from(`${prelude}\n${script}`, 'utf16le').toString('base64')
  const { status, stdout, stderr, error } = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    timeout: seconds * 1000,
  })
  if (status !== 0) throw new Error(`PowerShell ha fallado: ${error?.message ?? ''}\n${stdout}\n${stderr}`)
  return stdout.trim() ? JSON.parse(stdout) : undefined
}

/** La ventana de WinSparkle: sus textos, botones y casillas a la vista. Sin valor si no está. */
const readDialog = () =>
  automate(`
    $dialog = Dialog
    if ($dialog -ne [System.IntPtr]::Zero) {
      $controls = @(VisibleControls $dialog)
      $buttons = @($controls | Where-Object { $_.class -eq 'Button' -and $_.kind -ne 7 })
      @{
        texts = @($controls | Where-Object { $_.class -eq 'Static' -and $_.text } | ForEach-Object { $_.text })
        buttons = @($buttons | Where-Object { $_.kind -notin 2, 3, 5, 6 } | ForEach-Object { $_.text })
        checkBoxes = @($buttons | Where-Object { $_.kind -in 2, 3, 5, 6 } | ForEach-Object { $_.text })
      } | ConvertTo-Json -Compress
    }`)

/** Para entender un fallo: las ventanas de la app, si han dejado de responder y todos sus hijos. */
const dumpWindows = () =>
  automate(`
    ConvertTo-Json -Depth 4 -Compress -InputObject @(TopWindows | ForEach-Object {
      @{ window = Describe $_; hung = $Win32::IsHungAppWindow($_); children = @($Win32::Children($_) | ForEach-Object { Describe $_ }) }
    })`)

async function waitForDialog(text, seconds = 90) {
  let last
  try {
    return await waitFor(
      `la ventana con «${text}»`,
      () => {
        last = readDialog()
        return last?.texts.some((found) => found.includes(text)) && last
      },
      seconds,
    )
  } catch (error) {
    console.error('Ventana de actualización:', JSON.stringify(last))
    console.error('Ventanas de la app:', JSON.stringify(dumpWindows()))
    throw error
  }
}

const pressButton = (name) => automate(`PressButton '${name}'`)

/** Con el botón que se diga o, sin él, con WM_CLOSE, como el aspa. */
async function closeDialog(button) {
  if (button) pressButton(button)
  else automate(`$Win32::PostMessageW((Dialog), 0x0010, [System.IntPtr]::Zero, [System.IntPtr]::Zero) | Out-Null`)
  try {
    await waitFor('que se cierre la ventana de actualización', () => !readDialog())
  } catch (error) {
    console.error('Ventanas de la app:', JSON.stringify(dumpWindows()))
    throw error
  }
}

/** «Trastazo» → «Buscar actualizaciones…». El menú de JUCE se cierra si la app no está delante. */
const checkFromMenu = () =>
  automate(`
    $process = Get-Process Trastazo
    Foreground $process.MainWindowHandle
    $window = $Element::FromHandle($process.MainWindowHandle)
    $menuItem = [System.Windows.Automation.ControlType]::MenuItem
    Press (Controls $window $menuItem | Where-Object { $_.Current.Name -eq 'Trastazo' } | Select-Object -First 1)
    for ($i = 0; $i -lt 50; $i++) {
      Start-Sleep -Milliseconds 200
      $item = AppWindows | ForEach-Object { Controls $_ $menuItem } |
        Where-Object { $_.Current.Name -eq 'Buscar actualizaciones…' } | Select-Object -First 1
      if ($item) { Press $item; return }
    }
    throw 'No sale «Buscar actualizaciones…»'`)

/** Pulsa «Instalar actualización» y vigila el instalador hasta que vuelve a haber una app. */
const installAndWatch = () =>
  automate(
    `
    $old = (Get-Process Trastazo).Id
    PressButton 'Instalar actualización'
    $windows = @(); $command = $null
    $deadline = (Get-Date).AddSeconds(180)
    while ((Get-Date) -lt $deadline) {
      $setup = @(Get-Process 'Trastazo-Setup*' -ErrorAction SilentlyContinue)
      $windows += @($setup | Where-Object { $_.MainWindowHandle -ne 0 } | ForEach-Object { "$($_.ProcessName): $($_.MainWindowTitle)" })
      if ($setup -and -not $command) {
        $command = Get-CimInstance Win32_Process -Filter "Name LIKE 'Trastazo-Setup%'" |
          ForEach-Object CommandLine | Where-Object { $_ -match '/RELAUNCH' } | Select-Object -First 1
      }
      $new = @(Get-Process Trastazo -ErrorAction SilentlyContinue | Where-Object Id -ne $old)
      if ($command -and -not $setup -and $new) { break }
      Start-Sleep -Milliseconds 100
    }
    @{ command = $command; windows = @($windows | Select-Object -Unique); reopened = [bool]$new } | ConvertTo-Json -Compress`,
    240,
  )

const notices = (page) =>
  page.evaluate(`[...document.querySelectorAll('.update-notice:not([hidden])')].map((notice) => notice.textContent).join('|')`)

async function waitForNotice(page) {
  await waitFor('el aviso de la versión nueva', async () => (await notices(page)).includes(`Está disponible la versión ${NEXT}.`))
}

/** Unos segundos después de abrirse, WinSparkle no ha sacado ninguna ventana por su cuenta. */
async function assertNoWindow() {
  await sleep(5000)
  assert.equal(readDialog(), undefined, 'Se ha abierto sola la ventana de actualización')
}

const installedVersion = () => readRegistry(UNINSTALL, 'DisplayVersion')

async function main([version, captures]) {
  assert.ok(version && captures, 'Faltan la versión y la carpeta de las capturas')
  assert.notEqual(process.env.ASIO, 'ON', 'La versión con ASIO no se actualiza')
  mkdirSync(captures, { recursive: true })
  const work = mkdtempSync(join(process.env.RUNNER_TEMP, 'update-'))

  // La clave privada no sale de este proceso.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const publicBase64 = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64')

  function build(number) {
    const run = (file, args) => execFileSync(file, args, { stdio: 'inherit', timeout: 15 * 60_000 })
    run('cmake', [
      '-S', 'desktop', '-B', 'desktop/build', '-A', 'x64',
      `-DTRASTAZO_VERSION=${number}`, '-DTRASTAZO_ASIO=OFF',
      `-DTRASTAZO_FEED_URL=http://127.0.0.1:${PORT}/${FEED}`,
      `-DTRASTAZO_SPARKLE_PUBLIC_KEY=${publicBase64}`,
    ])
    run('cmake', ['--build', 'desktop/build', '--config', 'Release', '--target', 'Trastazo', '--parallel'])
    const folder = join(work, number)
    run(join(process.env['ProgramFiles(x86)'], 'Inno Setup 6', 'ISCC.exe'), [
      `/DVersion=${number}`,
      `/DWebView2Setup=${join(process.env.RUNNER_TEMP, 'MicrosoftEdgeWebview2Setup.exe')}`,
      `/O${folder}`,
      '/FTrastazo-Setup',
      'desktop\\installer\\Trastazo.iss',
    ])
    return join(folder, INSTALLER)
  }

  const oldInstaller = build(version)
  const newInstaller = readFileSync(build(NEXT))
  const tampered = Buffer.from(newInstaller)
  tampered[Math.floor(tampered.length / 2)] ^= 1

  const served = join(work, 'served')
  mkdirSync(served)
  const signature = sign(null, newInstaller, privateKey).toString('base64')
  // Con la forma del ejemplo, que es la que genera publish-appcast.mjs.
  const announce = (number) =>
    writeFileSync(
      join(served, FEED),
      readFileSync('desktop/protocol/appcast-windows.xml', 'utf8')
        .replaceAll('0.3.0/Trastazo-Setup.exe', `${number}/Trastazo-Setup.exe`)
        .replaceAll('>0.3.0<', `>${number}<`)
        .replace(/url="[^"]*"/, `url="http://127.0.0.1:${PORT}/${INSTALLER}"`)
        .replace(/sparkle:edSignature="[^"]*"/, `sparkle:edSignature="${signature}"`)
        .replace(/length="[^"]*"/, `length="${newInstaller.length}"`),
    )
  const requests = () => (existsSync(join(served, 'requests.log')) ? readFileSync(join(served, 'requests.log'), 'utf8').split('\n') : [])
  const downloads = () => requests().filter((name) => name === INSTALLER).length

  enableDebugging()
  spawnSync('taskkill', ['/F', '/IM', 'Trastazo.exe'], { timeout: 60_000 })
  execFileSync(oldInstaller, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { stdio: 'inherit', timeout: 5 * 60_000 })
  assert.equal(installedVersion(), version)

  // Sin servidor.
  let page = await openApp(captures, 'actualizar-sin-servidor.png')
  await assertNoWindow()
  assert.equal(await notices(page), '', 'Sin servidor no hay aviso')
  checkFromMenu()
  await waitForDialog('Se produjo un error al recuperar información de la actualización')
  captureScreen(join(captures, 'actualizar-sin-servidor-menu.png'))
  await closeDialog()

  const command = (event, message) =>
    page.evaluate(`window.__JUCE__.backend.emitEvent('${event}', ${JSON.stringify(message)})`)
  await command('soundCommand', { type: 'setVolume', volume: 80 })
  await command('soundCommand', { type: 'setMasterVolume', volume: 70 })
  await command('libraryCommand', {
    type: 'addSong',
    fileName: 'update-test.gp',
    data: Buffer.from('update test').toString('base64'),
    title: SONG,
    artist: 'Trastazo',
    instruments: [],
  })
  const library = join(settings, '..', 'library', 'library.json')
  await waitFor('la canción en la biblioteca', () => existsSync(library) && readFileSync(library, 'utf8').includes(SONG))
  await sleep(1500)
  await closeApp(page)
  console.log('Sin servidor: se abre, sin aviso, y el menú dice que no ha podido comprobarlo.')

  // Con la misma versión anunciada.
  announce(version)
  const server = new Worker(new URL(import.meta.url), { workerData: served })
  await sleep(1000)
  page = await openApp(captures, 'actualizar-misma-version.png')
  await waitFor('que la app pida el anuncio', () => requests().includes(FEED))
  await assertNoWindow()
  assert.equal(await notices(page), '', 'Con la misma versión no hay aviso')
  checkFromMenu()
  await waitForDialog(`Trastazo ${version} es actualmente la versión más reciente`)
  await closeDialog()
  await closeApp(page)
  console.log('Misma versión: sin aviso, y el menú dice que está al día.')

  // Con la 9.9.9: se cierra la ventana de novedades sin instalar.
  announce(NEXT)
  writeFileSync(join(served, INSTALLER), newInstaller)

  const offer = async () => {
    await page.evaluate(`document.querySelector('.update-notice:not([hidden]) button').click()`)
    const dialog = await waitForDialog('¡Una nueva versión de Trastazo está disponible!')
    assert.ok(dialog.buttons.includes('Instalar actualización'), `Botones: ${dialog.buttons.join()}`)
    return dialog
  }

  page = await openApp(captures, 'actualizar-primera-vez.png')
  await waitForNotice(page)
  await assertNoWindow()
  captureScreen(join(captures, 'actualizar-aviso.png'))
  const offered = await offer()
  for (const name of ['Omitir esta versión', 'Recordármelo más tarde']) assert.ok(offered.buttons.includes(name), `Falta ${name}`)
  assert.deepEqual(offered.checkBoxes, [], 'No hay casilla para instalar sin preguntar')
  await sleep(2000) // las novedades tardan en pintarse
  captureScreen(join(captures, 'actualizar-novedades.png'))
  await closeDialog()
  await sleep(2000)
  assert.equal(downloads(), 0, 'Cerrar la ventana no descarga nada')
  assert.ok(isRunning(), 'La app se ha cerrado')
  await closeApp(page)
  page = await openApp(captures, 'actualizar-otra-vez.png')
  await waitForNotice(page)
  await assertNoWindow()
  checkFromMenu()
  await waitForDialog('¡Una nueva versión de Trastazo está disponible!')
  await closeDialog()
  assert.equal(downloads(), 0, 'Mirar desde el menú no descarga nada')
  console.log('Cerrar las novedades no descarga nada, y al volver a abrir avisa.')

  // Una descarga cortada y un instalador con un byte cambiado.
  async function refuse(expected, capture) {
    const before = downloads()
    await offer()
    pressButton('Instalar actualización')
    await waitForDialog(expected)
    captureScreen(join(captures, capture))
    assert.ok(downloads() > before, 'No ha llegado a descargar')
    // En este estado, WM_CLOSE no la cerró en GitHub: se pulsa su botón.
    await closeDialog('Cancelar')
    await sleep(3000)
    assert.ok(isRunning(), 'La app se ha cerrado')
    assert.equal(installedVersion(), version, 'Se ha instalado')
  }

  writeFileSync(join(served, 'cut'), '')
  // Según cómo vea el corte Windows, es un fallo de descarga o de firma.
  await refuse('¡Error al actualizar!', 'actualizar-cortada.png')
  rmSync(join(served, 'cut'))
  writeFileSync(join(served, INSTALLER), tampered)
  await refuse('La actualización no está firmada adecuadamente.', 'actualizar-cambiada.png')
  console.log('Ni la descarga cortada ni el instalador cambiado se instalan.')

  // La buena.
  writeFileSync(join(served, INSTALLER), newInstaller)
  await offer()
  pressButton('Instalar actualización')
  await waitForDialog('Listo para instalar.', 180)
  captureScreen(join(captures, 'actualizar-lista.png'))
  page.close()
  const installation = installAndWatch()
  console.log('Instalador:', JSON.stringify(installation))
  assert.match(installation.command ?? '', /\/VERYSILENT\b.*\/RELAUNCH\b/, 'No se ha visto el instalador en silencio')
  assert.deepEqual(installation.windows, [], 'El instalador ha enseñado ventanas')
  assert.ok(installation.reopened, 'La app no se ha vuelto a abrir')
  assert.equal(installedVersion(), NEXT)
  const running = automate(`(Get-Process Trastazo).Path | ForEach-Object { (Get-Item $_).VersionInfo.ProductVersion } | ConvertTo-Json`)
  assert.equal(running, NEXT, 'La app abierta no es la nueva')
  assert.ok(existsSync(program))

  page = await connectToApp(captures)
  await assertNoWindow()
  await waitFor('la canción en la página', () => page.evaluate(`document.body.textContent.includes('${SONG}')`))
  const volumes = await page.evaluate(`[...document.querySelectorAll('input[type=range]')].map((control) => control.value).join()`)
  for (const volume of [/\b80\b/, /\b70\b/]) assert.match(volumes, volume)
  const { volume, masterVolume } = JSON.parse(readFileSync(settings, 'utf8'))
  assert.deepEqual({ volume, masterVolume }, { volume: 80, masterVolume: 70 })
  assert.ok(readFileSync(library, 'utf8').includes(SONG), 'Se ha perdido la canción')
  captureScreen(join(captures, 'actualizar-hecha.png'))
  checkFromMenu()
  await waitForDialog(`Trastazo ${NEXT} es actualmente la versión más reciente`)
  await closeDialog()
  await closeApp(page)
  await server.terminate()
  writeFileSync(join(captures, 'actualizar-ok.txt'), 'ok')
  console.log(`Actualizada de la ${version} a la ${NEXT}, con los volúmenes y la biblioteca.`)
}

if (!isMainThread) {
  serve(workerData)
} else {
  const args = process.argv.slice(2)
  try {
    await main(args)
  } catch (error) {
    console.error(error)
    if (args[1]) showState(args[1])
    spawnSync('taskkill', ['/F', '/IM', 'Trastazo.exe'], { timeout: 60_000 })
    // Con el servidor o la página abiertos, Node no terminaría solo.
    process.exit(1)
  }
}
