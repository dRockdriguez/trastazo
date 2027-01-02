// Recorre las pantallas de la página compilada en Chrome, a 1440×820 y a 1000×700. Guarda una captura de cada una,
// avisa de los controles que quedan fuera o tapados y mide el contraste de cada texto contra el peor píxel de detrás.
//
//   npm run build && node scripts/check-visual.mjs --output <carpeta>
//
// La ruta de Chrome va en CHROME_PATH (en Mac, por defecto, la de Google Chrome). La app de escritorio es falsa:
// solo contesta al protocolo, para ver la biblioteca, el Sonido y la grabación.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as alphaTab from '@coderline/alphatab';

const { values: options } = parseArgs({ options: { output: { type: 'string' } } });
const output = options.output ?? (await mkdtemp(join(tmpdir(), 'trastazo-visual-')));
await mkdir(output, { recursive: true });

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SIZES = [
  [1440, 820],
  [1000, 700],
];
const DEFAULT_CHROME =
  process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome';

/** Doce guitarras con nombres de 80 caracteres. */
function createLongScore() {
  const tracks = Array.from(
    { length: 12 },
    (_, index) => `\\track "${`Pista ${index + 1} de guitarra con un nombre muy largo `.repeat(3).slice(0, 80)}" :1 r`,
  );
  const settings = new alphaTab.Settings();
  const reader = new alphaTab.importer.AlphaTexImporter();
  reader.initFromString(`\\title "Doce pistas con un título también bastante largo" . ${tracks.join(' ')}`, settings);
  return new alphaTab.exporter.Gp7Exporter().export(reader.readScore(), settings);
}

/** Se ejecuta en la página antes que su código. Hace de app de escritorio. */
function installFakeApp() {
  const listeners = {};
  const emit = (name, data) => listeners[name]?.forEach((listener) => listener(structuredClone(data)));
  const state = {
    system: 'mac',
    inputKind: 'audio',
    input: {
      selected: { id: 'in', name: 'USB AUDIO CODEC, entrada 2' },
      connected: true,
      options: [{ id: 'in', name: 'USB AUDIO CODEC, entrada 2' }],
    },
    output: { selected: { id: 'out', name: 'Altavoces del MacBook Pro' }, connected: true, options: [] },
    plugins: [{ id: 'tone', name: 'ToneGrid', format: 'VST3' }],
    plugin: { selected: 'tone', status: 'ready' },
    canListen: true,
    listening: true,
    drums: { selected: null, connected: false, options: [{ id: 'kit', name: 'Simmons EDrum' }] },
    drumLearning: null,
    volume: 21,
    masterVolume: 100,
    metronomeVolume: 60,
    tracksPanelOpen: true,
    noteSpacing: 150,
    notices: [],
  };
  const app = { state, target: 0, songs: {}, emit };
  const song = (id, title, more = {}) => ({
    id,
    fileName: `${id}.gp`,
    title,
    artist: 'Trastazo',
    instruments: ['guitar', 'bass', 'drums'],
    folderId: null,
    timesPlayed: 3,
    secondsPlayed: 754,
    lastPlayedAt: 1790000000000,
    lastTrack: null,
    ...more,
  });
  const library = {
    type: 'library',
    folders: [{ id: 'f1', name: 'Para practicar', parentId: null }],
    songs: [
      song('quintet', 'Ejercicio de prueba', { timesPlayed: 12 }),
      song('long', 'Doce pistas con un título también bastante largo y que sigue un poco más'),
      song('demo', 'Demostración', { folderId: 'f1' }),
      song('drums', 'Demo de batería', { instruments: ['drums'] }),
      song('example', 'Canción de ejemplo', { artist: '', timesPlayed: 1 }),
    ],
  };
  const commands = {
    ready: () => emit('soundState', app.state),
    setCheckedNotes: ({ target }) => (app.target = target),
    requestLibrary: () => emit('libraryEvent', library),
    chooseImportFolder: () => emit('libraryEvent', { type: 'importScanning', name: 'Grupo de ensayo' }),
    // Entrega cada partitura hasta llegar a `importUntil`, para dejar el avance a la vista.
    readImportFile: ({ index }) => {
      if (index >= app.importUntil) return;
      const data = app.songs.quintet;
      setTimeout(() => emit('libraryEvent', index % 3 === 1 ? { type: 'importFileFailed', index } : { type: 'importFile', index, data }));
    },
    importSong: ({ index }) =>
      setTimeout(() => emit('libraryEvent', { type: 'importResult', index, result: ['added', 'present', 'repeated', 'failed'][index % 4] })),
    openSong: ({ id }) => emit('libraryEvent', { type: 'songContent', id, data: app.songs[id] ?? app.songs.quintet }),
    write: ({ id, position }) => setTimeout(() => emit('videoEvent', { type: 'written', id, position })),
    // Tarda, para poder ver «Cerrando el vídeo…».
    finish: ({ id }) => (app.finish = () => emit('videoEvent', { type: 'ready', id, url: 'about:blank' })),
  };
  setInterval(() => {
    emit('audioClock', { seconds: performance.now() / 1000, lead: 0.05, running: true });
    emit('inputLevel', { peak: 0.2 });
  }, 60);
  window.fakeApp = app;
  window.__JUCE__ = {
    backend: {
      addEventListener: (name, listener) => void (listeners[name] ??= []).push(listener),
      emitEvent: (_name, command) => commands[command.type]?.(command),
    },
  };
}

/** Se ejecuta en la página: lo que no se ve entero o está tapado. Con `scroll`, desplazando antes hasta cada cosa. */
function findHidden(scroll) {
  const problems = [];
  const selector =
    'button, select, input:not([type=file]):not([type=radio]), .add-songs, .open-score, .score li label, ' +
    '[role=meter], [role=slider], summary, kbd, h1, h2, video';
  const root = document.querySelector('dialog[open]') ?? document.body;
  const name = (element) =>
    `${element.tagName.toLowerCase()} «${(element.getAttribute('aria-label') ?? element.textContent).trim().slice(0, 40)}»`;
  const scrollerOf = (element) => {
    for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight + 1) {
        return parent;
      }
    }
    return null;
  };
  const scrolled = new Set();
  for (const element of root.querySelectorAll(selector)) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const scroller = scrollerOf(element);
    // En las listas largas, desplazar es lo normal.
    if (scroll || scroller) element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (scroller) scrolled.add(scroller.className || scroller.tagName.toLowerCase());
    const box = element.getBoundingClientRect();
    if (box.left < -0.5 || box.top < -0.5 || box.right > innerWidth + 0.5 || box.bottom > innerHeight + 0.5) {
      problems.push(`fuera de la ventana: ${name(element)}`);
      continue;
    }
    const inset = 3;
    const menu = document.querySelector('.folder-menu');
    const covered = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + inset, box.top + box.height / 2],
      [box.right - inset, box.top + box.height / 2],
    ].some(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      // Lo que queda detrás del menú abierto es lo normal.
      if (menu?.contains(hit) && !menu.contains(element)) return false;
      return !hit || !(element.contains(hit) || hit.contains(element) || hit.closest('label')?.contains(element));
    });
    if (covered) problems.push(`tapado o cortado: ${name(element)}`);
  }
  for (const element of root.querySelectorAll('*')) {
    const style = getComputedStyle(element);
    if (style.textOverflow === 'ellipsis' && !element.matches('select, input') && element.scrollWidth > element.clientWidth + 1) {
      problems.push(`texto recortado: ${name(element)}`);
    }
  }
  // A 1440×820, el Sonido y sus avisos se ven enteros sin desplazar.
  const corner = document.querySelector('.sound-corner');
  if (!scroll && corner?.checkVisibility() && corner.scrollHeight > corner.clientHeight + 1) {
    problems.push(`el Sonido no se ve entero: le faltan ${corner.scrollHeight - corner.clientHeight} px`);
  }
  // En su posición inicial, el recuadro de la cámara no tapa ningún panel.
  const camera = document.querySelector('.camera-frame');
  if (camera?.checkVisibility()) {
    const cover = camera.getBoundingClientRect();
    const { videoWidth, videoHeight } = camera.querySelector('video');
    if (Math.abs(videoWidth / videoHeight - 16 / 9) > 0.01) problems.push(`la cámara no es 16:9: ${videoWidth}x${videoHeight}`);
    for (const panel of document.querySelectorAll('.legend, .tracks-panel')) {
      const box = panel.getBoundingClientRect();
      if (box.left < cover.right && box.right > cover.left && box.top < cover.bottom && box.bottom > cover.top) {
        problems.push(`el recuadro de la cámara tapa ${panel.className}`);
      }
    }
  }
  for (const element of document.querySelectorAll('*')) element.scrollTop = 0;
  return { problems, scrolled: [...scrolled] };
}

/** Se ejecuta en la página: dónde está cada texto a la vista, con su color y lo que se le exige. */
function findTexts() {
  const texts = [];
  const root = document.querySelector('dialog[open]') ?? document.body;
  const add = (element, rects, text, pseudo) => {
    const style = getComputedStyle(element);
    const size = parseFloat(style.fontSize);
    if (size === 0 || !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return;
    const color = getComputedStyle(element, pseudo).color.match(/[\d.]+/g).map(Number);
    const needed = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700) ? 3 : 4.5;
    for (const rect of rects) {
      // La caja de la letra sobresale de su línea, donde no pinta nada: se mide lo que ocupan las letras.
      const spare = Math.max(0, rect.bottom - rect.top - size * 1.15) / 2;
      // La parte que no recorta ningún contenedor.
      let { left, right } = rect;
      let top = rect.top + spare;
      let bottom = rect.bottom - spare;
      for (let parent = element; parent && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflow === 'visible') continue;
        const box = parent.getBoundingClientRect();
        left = Math.max(left, box.left);
        top = Math.max(top, box.top);
        right = Math.min(right, box.right);
        bottom = Math.min(bottom, box.bottom);
      }
      left = Math.max(left, 0);
      top = Math.max(top, 0);
      right = Math.min(right, innerWidth);
      bottom = Math.min(bottom, innerHeight);
      if (right - left < 2 || bottom - top < 6) continue;
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (!hit || !(element.contains(hit) || hit.contains(element))) continue;
      texts.push({ text: text.slice(0, 40), color, needed, box: [left, top, right - left, bottom - top] });
    }
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const element = node.parentElement;
    if (!node.textContent.trim() || element.closest('option, svg, .count-in, script')) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    add(element, [...range.getClientRects()], node.textContent.trim());
  }
  for (const element of root.querySelectorAll('select, input[type=search], input[type=text]')) {
    const box = element.getBoundingClientRect();
    const inner = { left: box.left + 8, top: box.top + 10, right: box.right - 24, bottom: box.bottom - 10 };
    const value = element.tagName === 'SELECT' ? element.selectedOptions[0]?.text : element.value;
    if (value) add(element, [inner], value);
    else if (element.placeholder) add(element, [inner], element.placeholder, '::placeholder');
  }
  return texts;
}

/** Se ejecuta en la página: el peor contraste de cada texto contra la captura sin textos. */
async function measureContrast(screenshot, texts) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${screenshot}`)).blob());
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const linear = (value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return texts.map(({ text, color: [r, g, b, alpha = 1], needed, box }) => {
    const [x, y, width, height] = box.map(Math.floor);
    const { data } = context.getImageData(x, y, Math.max(width, 1), Math.max(height, 1));
    let worst = 21;
    for (let index = 0; index < data.length; index += 4) {
      const [br, bg, bb] = data.subarray(index, index + 3);
      const mix = (front, back) => front * alpha + back * (1 - alpha);
      const a = luminance(mix(r, br), mix(g, bg), mix(b, bb));
      const c = luminance(br, bg, bb);
      worst = Math.min(worst, (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05));
    }
    return { text, needed, worst };
  });
}

function serveDist() {
  const types = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
  };
  const server = createServer(async ({ url }, response) => {
    const path = normalize(new URL(url, 'http://localhost').pathname);
    try {
      const content = await readFile(join(DIST, path === '/' ? 'index.html' : path));
      response.writeHead(200, { 'Content-Type': types[extname(path) || '.html'] ?? 'application/octet-stream' });
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** Habla con Chrome con su protocolo de depuración, para no añadir dependencias. */
async function openChrome(profile) {
  const chrome = spawn(process.env.CHROME_PATH ?? DEFAULT_CHROME, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--enable-unsafe-swiftshader',
    '--disable-component-update',
    '--disable-background-networking',
    '--hide-scrollbars',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    'about:blank',
  ]);
  const port = await new Promise((resolve, reject) => {
    let text = '';
    chrome.on('error', reject);
    chrome.on('exit', () => reject(new Error(`Chrome se ha cerrado: ${text}`)));
    chrome.stderr.on('data', (data) => {
      text += data;
      const match = text.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/);
      if (match) resolve(match[1]);
    });
  });
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(targets.find(({ type }) => type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let lastId = 0;
  const pending = new Map();
  const errors = [];
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { resolve, reject } = pending.get(id);
      pending.delete(id);
      if (error) reject(new Error(error.message));
      else resolve(result);
    }
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params }));
    });
  await send('Runtime.enable');
  await send('Page.enable');
  return {
    send,
    errors,
    async evaluate(expression) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async close() {
      const closed = once(chrome, 'exit');
      chrome.kill();
      await closed;
    },
  };
}

const HIDE_TEXT =
  '*, *::before, *::after, ::placeholder { color: transparent !important; -webkit-text-fill-color: transparent !important; ' +
  'text-shadow: none !important; text-decoration-color: transparent !important; }';

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const failures = [];
const server = await serveDist();
const profile = await mkdtemp(join(tmpdir(), 'trastazo-visual-profile-'));
const chrome = await openChrome(profile);

async function shoot() {
  const { data } = await chrome.send('Page.captureScreenshot', { format: 'png' });
  return data;
}

async function check(label, [width, height]) {
  await sleep(350);
  const id = `${width}x${height}-${label}`;
  const { problems, scrolled } = await chrome.evaluate(`(${findHidden})(${width < 1440})`);
  await sleep(100);
  const screenshot = await shoot();
  await writeFile(join(output, `${id}.png`), Buffer.from(screenshot, 'base64'));
  const texts = await chrome.evaluate(`(${findTexts})()`);
  await chrome.evaluate(
    `{ const style = document.createElement('style'); style.id = 'hide-text'; style.textContent = ${JSON.stringify(HIDE_TEXT)}; document.head.append(style); }`,
  );
  await sleep(100);
  const background = await shoot();
  await chrome.evaluate("document.getElementById('hide-text').remove()");
  const results = await chrome.evaluate(`(${measureContrast})('${background}', ${JSON.stringify(texts)})`);
  const low = results.filter(({ worst, needed }) => worst < needed);
  const lowest = Math.min(...results.map(({ worst }) => worst));
  console.log(`${id}: ${results.length} textos, contraste mínimo ${lowest.toFixed(2)}`);
  if (scrolled.length > 0) console.log(`  se desplaza: ${scrolled.join(', ')}`);
  for (const problem of problems) failures.push(`${id}: ${problem}`);
  for (const { text, worst, needed } of low) failures.push(`${id}: contraste ${worst.toFixed(2)} < ${needed} en «${text}»`);
}

/** Espera a que la expresión dé algo. */
async function waitFor(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await chrome.evaluate(`Boolean(${expression})`)) return;
    await sleep(100);
  }
  throw new Error(`No llega: ${expression} ${chrome.errors.join(" | ")}`.trim());
}

// Con un diálogo abierto, solo valen sus botones: fuera de él puede haber otro con el mismo texto.
const byText = (text) =>
  `[...(document.querySelector('dialog[open]') ?? document).querySelectorAll('button')].find((each) => each.textContent === ${JSON.stringify(text)} && each.checkVisibility())`;
const click = async (text) => {
  await waitFor(byText(text));
  await chrome.evaluate(`${byText(text)}.click()`);
};
const playOption = (index) => `document.querySelectorAll('input[name=played-track]')[${index}]`;

async function press(key) {
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
}

/** Marca un trozo arrastrando por el minimapa. */
async function markLoop() {
  const { x, y, width } = await chrome.evaluate(
    "(({ x, y, width, height }) => ({ x, y: y + height / 2, width }))(document.querySelector('.minimap').getBoundingClientRect())",
  );
  const mouse = (type, position, buttons) =>
    chrome.send('Input.dispatchMouseEvent', { type, x: x + width * position, y, button: 'left', buttons });
  await mouse('mousePressed', 0.3, 1);
  await mouse('mouseMoved', 0.6, 1);
  await mouse('mouseReleased', 0.6, 0);
}

async function load(url, size) {
  await chrome.send('Emulation.setDeviceMetricsOverride', {
    width: size[0],
    height: size[1],
    deviceScaleFactor: 1,
    mobile: false,
  });
  await chrome.send('Page.navigate', { url: 'about:blank' });
  await chrome.send('Page.navigate', { url });
  await waitFor("document.querySelector('#app')?.childElementCount && document.fonts.status === 'loaded'");
}

async function tourApp(url, size, scores) {
  await load(url, size);
  await chrome.evaluate(`Object.assign(fakeApp.songs, ${JSON.stringify(scores)})`);
  await waitFor("document.querySelector('.songs li')");
  await chrome.evaluate("document.querySelector('.songs input').click()");
  await check('app-1-biblioteca', size);
  await chrome.evaluate("document.querySelector('[aria-label^=\"Quitar \"]').click()");
  await check('app-2-quitar', size);
  await click('Cancelar');

  await chrome.evaluate("fakeApp.emit('updateState', { version: '0.3.0', needsMove: false })");
  await check('app-2b-biblioteca-version-nueva', size);
  await chrome.evaluate("fakeApp.emit('updateState', { version: null, needsMove: false })");

  await chrome.evaluate(`fakeApp.emit('libraryEvent', { type: 'addResult', fileName: 'ensayo.gp', result: 'duplicate' })`);
  await check('app-3-biblioteca-aviso', size);

  await click('Ejercicio de prueba');
  await waitFor(playOption(0));
  await check('app-4-preparacion-sin-pista', size);
  await press('ArrowDown');
  await press('ArrowDown');
  await press('ArrowUp');
  await check('app-5-preparacion', size);
  await chrome.evaluate(
    "fakeApp.state.notices = [{ code: 'feedbackRisk' }, { code: 'deviceFailed', name: 'USB AUDIO CODEC' }]; fakeApp.emit('soundState', fakeApp.state)",
  );
  await click('Sonido');
  await check('app-6-sonido-con-avisos', size);
  await chrome.evaluate("fakeApp.state.notices = []; fakeApp.emit('soundState', fakeApp.state)");
  await check('app-7-sonido', size);

  // Con una batería, en el sitio del plugin van los pads. Con avisos y un golpe, es cuando más ocupa.
  await useInput('midi', [{ code: 'deviceFailed', name: 'Altavoces del MacBook Pro' }, { code: 'drumsFailed', name: 'Simmons EDrum' }]);
  await check('app-7b-sonido-bateria-con-avisos', size);
  await useInput('midi', []);
  await check('app-7c-sonido-bateria', size);
  await chrome.evaluate("fakeApp.state.drumLearning = 'hiHatClosed'; fakeApp.emit('soundState', fakeApp.state)");
  await check('app-7d-sonido-bateria-asignando', size);
  await chrome.evaluate("fakeApp.state.drumLearning = null; fakeApp.emit('soundState', fakeApp.state)");
  await useInput('audio', []);

  await click('Tocar');
  await click('Cuenta atrás');
  await markLoop();
  await click('Grabar vídeo');
  await waitFor(`${byText('Grabar vídeo')}?.getAttribute('aria-pressed') === 'true'`);
  await waitFor("document.querySelector('.camera-frame video').videoWidth > 0");
  await check('app-8-juego', size);
  await click('Reproducir');
  await sleep(1500);
  await chrome.evaluate("fakeApp.emit('noteMarks', { target: fakeApp.target, marks: [[0, true], [1, false]] })");
  await chrome.evaluate("fakeApp.state.notices = [{ code: 'feedbackRisk' }]; fakeApp.emit('soundState', fakeApp.state)");
  await check('app-9-juego-sonando', size);
  await useInput('midi', []);
  await check('app-9b-juego-bateria', size);
  await useInput('audio', [{ code: 'feedbackRisk' }]);
  await click('Pausar');
  await waitFor('fakeApp.finish');
  await check('app-10-cerrando-video', size);
  await chrome.evaluate('fakeApp.finish()');
  await waitFor("document.querySelector('.recorded-video[open]')");
  await check('app-11-tu-video', size);

  // Doce pistas con nombres largos: se recorren con las flechas.
  await load(url, size);
  await chrome.evaluate(`Object.assign(fakeApp.songs, ${JSON.stringify(scores)})`);
  await waitFor("document.querySelector('.songs li')");
  await chrome.evaluate("[...document.querySelectorAll('.songs li button')].find((each) => each.textContent.startsWith('Doce')).click()");
  await waitFor(playOption(11));
  for (let index = 0; index < 12; index++) await press('ArrowDown');
  const shown = await chrome.evaluate(`(() => {
    const row = ${playOption(11)}.closest('li').querySelector('strong').getBoundingClientRect();
    const list = document.querySelector('.score ul').getBoundingClientRect();
    const play = ${byText('Tocar')}.getBoundingClientRect();
    return { chosen: ${playOption(11)}.checked && row.top >= list.top - 1 && row.bottom <= list.bottom + 1, play: play.bottom <= innerHeight };
  })()`);
  if (!shown.chosen) failures.push(`${size.join('x')}: la última de las doce pistas no queda a la vista`);
  if (!shown.play) failures.push(`${size.join('x')}: «Tocar» no queda a la vista con doce pistas`);
  await check('app-12-doce-pistas', size);
  await click('Sonido');
  await check('app-13-doce-pistas-sonido', size);
}

/** Cambia la clase de la entrada en uso, como haría la app al elegir en «Entrada». */
async function useInput(kind, notices) {
  const drums = kind === 'midi';
  await chrome.evaluate(`{
    const { state, emit } = fakeApp;
    state.inputKind = '${kind}';
    state.drums.selected = ${drums} ? state.drums.options[0] : null;
    state.drums.connected = ${drums};
    state.notices = ${JSON.stringify(notices)};
    emit('soundState', state);
    if (${drums}) emit('drumHit', { note: 38, pad: 'snare' });
  }`);
}

/** Carpetas en varios niveles y «Añadir carpeta»: buscando, el avance, el resumen y sin partituras. */
async function tourFolders(url, size, scores) {
  await load(url, size);
  await chrome.evaluate(`Object.assign(fakeApp.songs, ${JSON.stringify(scores)})`);
  await waitFor("document.querySelector('.songs li')");
  const folder = (id, name, parentId = null) => ({ id, name, parentId });
  const folders = [
    folder('g', 'Grupo de ensayo'),
    folder('d', 'Directo', 'g'),
    folder('y', 'Gira de verano con un nombre bastante largo', 'd'),
    folder('b', 'Bises', 'y'),
    folder('i', 'Ideas', 'g'),
    folder('r', 'Rock'),
    folder('s', 'Solos', 'r'),
    folder('j', 'Jazz'),
    folder('p', 'Para practicar'),
  ];
  const show = (songs) =>
    chrome.evaluate(`fakeApp.emit('libraryEvent', ${JSON.stringify({ type: 'library', folders, songs })})`);
  await show([]);
  await check('carpetas-0-sin-canciones', size);
  await show(
    ['g', 'd', 'y', 'b', 'r'].map((folderId, index) => ({
      id: folderId,
      fileName: `${folderId}.gp`,
      title: `Canción de ensayo ${index + 1}`,
      artist: 'Trastazo',
      instruments: ['guitar', 'bass'],
      folderId,
      timesPlayed: 2,
      secondsPlayed: 90,
      lastPlayedAt: null,
      lastTrack: null,
    })),
  );
  await check('carpetas-1-arbol', size);
  await click('Directo');
  await check('carpetas-2-arbol-elegida', size);
  await chrome.evaluate("document.querySelector('.folder-actions').click()");
  await click('Borrar');
  await check('carpetas-3-borrar', size);
  await click('Cancelar');

  await click('Añadir carpeta');
  await check('carpetas-4-buscando', size);
  const files = Array.from({ length: 24 }, (_, index) => `Directo/2025/Canción número ${index + 1} del repertorio.gp`);
  const scanned = JSON.stringify({ type: 'importScanned', files, unreadable: ['Privada'] });
  await chrome.evaluate(`fakeApp.importUntil = 9; fakeApp.emit('libraryEvent', ${scanned})`);
  await waitFor("document.querySelector('.import').textContent.includes('Llevas 9 de 24')");
  await check('carpetas-5-avance', size);
  await click('Cancelar');
  await check('carpetas-6-cancelado', size);
  await click('Cerrar');

  await click('Añadir carpeta');
  await chrome.evaluate(`fakeApp.importUntil = 24; fakeApp.emit('libraryEvent', ${scanned})`);
  await waitFor(byText('Cerrar'));
  await check('carpetas-7-resumen', size);
  await click('Cerrar');

  await click('Añadir carpeta');
  await chrome.evaluate("fakeApp.emit('libraryEvent', { type: 'importScanned', files: [], unreadable: [] })");
  await check('carpetas-8-sin-partituras', size);
}

/** La biblioteca: llena, con la franja, la barra para mover, el menú y los campos de carpeta, vacía y muy larga. */
async function tourLibrary(url, size) {
  await load(url, size);
  await waitFor("document.querySelector('.songs li')");
  const update = (state) => chrome.evaluate(`fakeApp.emit('updateState', ${JSON.stringify(state)})`);
  const show = (folders, songs) =>
    chrome.evaluate(`fakeApp.emit('libraryEvent', ${JSON.stringify({ type: 'library', folders, songs })})`);
  const folder = (id, name, parentId = null) => ({ id, name, parentId });
  const folders = [
    folder('d', 'Directo'),
    folder('e', 'Ensayo'),
    folder('c', 'Calentamiento', 'e'),
    folder('v', 'Versiones', 'e'),
    folder('p', 'Por aprender'),
  ];
  const songs = Array.from({ length: 60 }, (_, index) => ({
    id: `s${index}`,
    fileName: `s${index}.gp`,
    title: `Canción de ensayo ${String(index + 1).padStart(2, '0')}`,
    artist: 'Trastazo',
    instruments: ['guitar', 'bass', 'drums'],
    folderId: index < 2 ? 'e' : null,
    timesPlayed: index,
    secondsPlayed: 754,
    lastPlayedAt: 1790000000000,
    lastTrack: null,
  }));
  const chooseMenu = "document.querySelector('.folder-actions').click()";

  await show(folders, songs.slice(0, 6));
  await check('biblioteca-1-llena', size);
  await update({ version: '0.3.0', needsMove: false });
  await check('biblioteca-2-franja', size);
  await chrome.evaluate("[...document.querySelectorAll('.songs input')].slice(0, 2).forEach((box) => box.click())");
  await check('biblioteca-3-franja-y-barra', size);
  await click('Cancelar');
  await click('Ensayo');
  await chrome.evaluate(chooseMenu);
  await check('biblioteca-4-menu', size);
  await click('Crear subcarpeta');
  await check('biblioteca-5-subcarpeta', size);
  await press('Escape');
  await chrome.evaluate(chooseMenu);
  await click('Renombrar');
  await check('biblioteca-6-renombrar', size);
  await press('Escape');
  await click('+ Nueva carpeta');
  await chrome.send('Input.insertText', { text: 'Verano' });
  await check('biblioteca-7-nueva-carpeta', size);
  // Con un Intro de verdad, que envía el formulario.
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  if (!(await chrome.evaluate(`Boolean(${byText('+ Nueva carpeta')})`))) {
    failures.push(`${size.join('x')}: Intro no crea la carpeta`);
  }

  await click('Todas');
  await show(folders, songs);
  await chrome.evaluate("document.querySelector('.songs input').click()");
  const end = await chrome.evaluate(`(() => {
    const list = document.querySelector('.songs');
    list.scrollTop = list.scrollHeight;
    const last = list.lastElementChild.getBoundingClientRect();
    const bar = document.querySelector('.mover').getBoundingClientRect();
    return { covered: last.bottom > bar.top + 0.5, inside: bar.bottom <= innerHeight + 0.5 && bar.top >= 0 };
  })()`);
  if (end.covered) failures.push(`${size.join('x')}: la barra para mover tapa la última canción`);
  if (!end.inside) failures.push(`${size.join('x')}: la barra para mover no se ve sin desplazarse`);
  await check('biblioteca-8-lista-larga', size);

  await show([], []);
  await check('biblioteca-9-vacia-con-franja', size);
  await update({ version: null, needsMove: false });
  await check('biblioteca-10-vacia', size);
  await update({ version: null, needsMove: true });
  await check('biblioteca-11-vacia-mover-app', size);
}

async function tourBrowser(url, size, scores) {
  await load(url, size);
  await check('web-1-inicio', size);
  await chrome.evaluate(`{
    const files = new DataTransfer();
    files.items.add(new File([Uint8Array.from(atob('${scores.quintet}'), (each) => each.charCodeAt(0))], 'prueba.gp'));
    const selector = document.querySelector('input[type=file]');
    selector.files = files.files;
    selector.dispatchEvent(new Event('change'));
  }`);
  await waitFor(playOption(0));
  await chrome.evaluate(`${playOption(0)}.click()`);
  await check('web-2-preparacion', size);
  await click('Tocar');
  await check('web-3-juego', size);
}

try {
  const scores = {
    quintet: (await readFile(new URL('../tests/scores/quintet.gp', import.meta.url))).toString('base64'),
    long: Buffer.from(createLongScore()).toString('base64'),
  };
  const url = `http://127.0.0.1:${server.address().port}/`;
  for (const size of SIZES) await tourBrowser(url, size, scores);
  await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${installFakeApp})()` });
  for (const size of SIZES) await tourApp(url, size, scores);
  for (const size of SIZES) await tourFolders(url, size, scores);
  for (const size of SIZES) await tourLibrary(url, size);
} finally {
  await chrome.close();
  server.close();
  await rm(profile, { recursive: true, force: true, maxRetries: 5 });
}

for (const error of chrome.errors) failures.push(`error en la página: ${error}`);
console.log(`Capturas en ${output}`);
console.log(failures.length === 0 ? 'CUMPLE' : `NO CUMPLE:\n${failures.join('\n')}`);
process.exitCode = failures.length === 0 ? 0 : 1;
