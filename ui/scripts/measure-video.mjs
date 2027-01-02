// Graba un vídeo de verdad con la página compilada, en Chrome, y mide si la imagen y el sonido van a la vez.
//
//   npm run build && node scripts/measure-video.mjs --seconds 300 --output /tmp/video.mp4
//
// Hacen falta ffmpeg, ffprobe y un Chrome con H.264, como Chrome for Testing: su ruta va en CHROME_PATH.
// La app de escritorio es falsa: solo da la hora, el sonido y las respuestas del protocolo. Lo demás es lo real.
// Cada 10 segundos cae un bombo en la autopista, que desaparece al llegar a su instante, y la app da un clic.
// La cámara simulada da un destello cada 3 segundos.
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, open, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import * as alphaTab from '@coderline/alphatab';

const run = promisify(execFile);

const { values: options } = parseArgs({
  options: {
    seconds: { type: 'string', default: '300' },
    /** Lo que se adelanta el reloj de la app al de la página, en partes por millón. */
    drift: { type: 'string', default: '100' },
    output: { type: 'string', default: join(tmpdir(), 'trastazo-video.mp4') },
    window: { type: 'string', default: '500,720' },
  },
});
const seconds = Number(options.seconds);
if (!(seconds >= 20 && seconds % 10 === 0)) throw new Error('--seconds tiene que ser un múltiplo de 10, desde 20');

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const SAMPLE_RATE = 48000;
/** Límites de la spec, en milisegundos. */
const MAX_SOUND_ERROR = 25;
const MAX_CAMERA_ERROR = 50;
// Sin tarjeta gráfica, algún tirón adelanta la cámara una de sus imágenes, 33 ms, durante un instante.
const MAX_FAR_CAMERA_PART = 0.05;
/** Pequeña, porque sin tarjeta gráfica Chrome no da para más y saltaría imágenes. */
const CAMERA = { width: 640, height: 360, rate: 30, period: 3 };

/** A 96 pulsos por minuto, cuatro compases duran 10 segundos: los bombos caen en el 5, el 15, el 25… */
function createScore() {
  const group = [':1 r', ':1 r', ':4 "Kick (hit)" r r r', ':1 r'];
  const bars = Array(seconds / 10).fill(group).flat().join(' | ');
  const settings = new alphaTab.Settings();
  const reader = new alphaTab.importer.AlphaTexImporter();
  reader.initFromString(
    `\\title "Prueba" \\tempo 96 . \\track "Batería" "Bat" \\instrument percussion \\articulation defaults ${bars}`,
    settings,
  );
  return new alphaTab.exporter.Gp7Exporter().export(reader.readScore(), settings);
}
const hitSeconds = Array.from({ length: seconds / 10 }, (_, index) => 5 + 10 * index);

/** Se ejecuta en la página antes que su código. Hace de motor. */
function installFakeApp({ driftPpm, hitSeconds, sampleRate }) {
  const LEAD = 0.05;
  const listeners = {};
  const report = { from: null, clicks: [], cameraFlashes: [], frames: 0 };
  const appTime = (pageSeconds) => 1234.5 + pageSeconds * (1 + driftPpm / 1e6);
  const now = () => appTime(performance.now() / 1000);
  const emit = (name, data) => listeners[name]?.forEach((listener) => listener(data));
  let nextSample = null;

  const state = {
    system: 'mac',
    inputKind: 'audio',
    input: { selected: null, connected: false, options: [] },
    output: { selected: null, connected: false, options: [] },
    drums: { selected: null, connected: false, options: [] },
    drumLearning: null,
    plugins: [],
    plugin: { selected: null, status: 'none' },
    canListen: false,
    listening: false,
    volume: 50,
    masterVolume: 100,
    metronomeVolume: 50,
    tracksPanelOpen: false,
    noteSpacing: 150,
    notices: [],
  };

  const commands = {
    ready: () => emit('soundState', state),
    setTransport({ playing, startsAt, seconds, countIn, speed }) {
      const songStart = startsAt + (countIn.beats * countIn.secondsPerBeat) / speed;
      report.clicks = playing ? hitSeconds.map((hit) => songStart + (hit - seconds) / speed) : [];
    },
    start({ from }) {
      report.from = from;
      nextSample = Math.round(from * sampleRate);
    },
    write: (command) => window.fakeAppWrite(JSON.stringify(command)),
    finish() {
      nextSample = null;
      window.fakeAppFinish('');
    },
    discard: () => window.fakeAppFinish('La página ha descartado la grabación'),
  };

  /** Un pitido de 20 ms que empieza de golpe. */
  function sampleAt(index) {
    for (const click of report.clicks) {
      const age = index - Math.round(click * sampleRate);
      if (age >= 0 && age < 0.02 * sampleRate) return 0.8 * Math.cos((2 * Math.PI * 1000 * age) / sampleRate);
    }
    return 0;
  }

  function sendSound() {
    if (nextSample === null) return;
    const count = Math.floor(now() * sampleRate) - nextSample;
    if (count <= 0) return;
    const samples = new Float32Array(count * 2);
    for (let index = 0; index < count; index++) samples.fill(sampleAt(nextSample + index), index * 2, index * 2 + 2);
    const bytes = new Uint8Array(samples.buffer);
    let text = '';
    for (let start = 0; start < bytes.length; start += 0x8000) {
      text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
    }
    emit('videoEvent', { type: 'sound', seconds: nextSample / sampleRate, sampleRate, data: btoa(text) });
    nextSample += count;
  }

  // Como la app, que manda las dos cosas cada 60 ms.
  setInterval(() => {
    emit('audioClock', { seconds: now(), lead: LEAD, running: true });
    sendSound();
  }, 60);
  requestAnimationFrame(function frame() {
    if (nextSample !== null) report.frames++;
    requestAnimationFrame(frame);
  });

  /**
   * Apunta cuándo da la cámara cada destello, con otra copia que no usa la grabación. La marca de cada imagen va
   * con otro reloj, que además se va separando del de la página: el retraso más corto de las últimas 300 dice
   * cuánto. Así no cuenta lo que tarde la página.
   */
  async function watchCamera(stream) {
    const { readable } = new MediaStreamTrackProcessor({ track: stream.getVideoTracks()[0].clone() });
    const reader = readable.getReader();
    const pixels = new Uint8Array(64);
    const flashes = [];
    const delays = [];
    let wasLit = true;
    for (;;) {
      const { value: frame, done } = await reader.read();
      if (done) return;
      const captured = frame.timestamp / 1e6;
      delays.push(performance.now() / 1000 - captured);
      if (delays.length > 300) delays.shift();
      await frame.copyTo(pixels, { rect: { x: 320, y: 180, width: 2, height: 2 } });
      frame.close();
      const isLit = pixels[0] > 128;
      if (isLit && !wasLit) flashes.push(captured + Math.min(...delays));
      wasLit = isLit;
      report.cameraFlashes = flashes.map(appTime);
    }
  }
  const { mediaDevices } = navigator;
  const getUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
  mediaDevices.getUserMedia = async (constraints) => {
    const stream = await getUserMedia(constraints);
    void watchCamera(stream);
    return stream;
  };

  window.fakeApp = { report, emit };
  window.__JUCE__ = {
    backend: {
      addEventListener: (name, listener) => void (listeners[name] ??= []).push(listener),
      emitEvent: (_name, command) => commands[command.type]?.(command),
    },
  };
}

/** Se ejecuta en la página: hace lo que haría el usuario, hasta empezar a grabar. */
async function startRecording(scoreBase64) {
  const waitFor = async (what, find) => {
    for (let attempt = 0; attempt < 300; attempt++) {
      const found = find();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`No aparece ${what}. La página dice: ${document.body.innerText}`);
  };
  const button = (text) => [...document.querySelectorAll('button')].find((each) => each.textContent === text);

  const files = new DataTransfer();
  files.items.add(new File([Uint8Array.from(atob(scoreBase64), (each) => each.charCodeAt(0))], 'prueba.gp'));
  const selector = await waitFor('el selector', () => document.querySelector('input[type=file]'));
  selector.files = files.files;
  selector.dispatchEvent(new Event('change'));
  (await waitFor('la pista', () => document.querySelector('input[name=played-track]'))).click();
  button('Tocar').click();
  button('Cuenta atrás').click();
  button('Grabar vídeo').click();
  await waitFor('el botón encendido', () => button('Grabar vídeo')?.getAttribute('aria-pressed') === 'true');
  await waitFor('la cámara', () => document.querySelector('.camera-frame video').videoWidth > 0);
  await new Promise((resolve) => setTimeout(resolve, 1000));
  button('Reproducir').click();
  const { width, height } = document.querySelector('.highway canvas');
  return `${width}x${height}`;
}

function serveDist() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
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
async function openChrome(folder, camera) {
  const chrome = spawn(process.env.CHROME_PATH ?? 'google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--remote-debugging-port=0',
    `--user-data-dir=${join(folder, 'profile')}`,
    `--window-size=${options.window}`,
    '--enable-unsafe-swiftshader',
    '--disable-component-update',
    '--disable-background-networking',
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    `--use-file-for-fake-video-capture=${camera}`,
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
  const bindings = {};
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { resolve, reject } = pending.get(id);
      pending.delete(id);
      if (error) reject(new Error(error.message));
      else resolve(result);
    }
    if (method === 'Runtime.bindingCalled') bindings[params.name](params.payload);
    if (method === 'Runtime.exceptionThrown') console.error('Error en la página:', params.exceptionDetails);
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
    async bind(name, listener) {
      bindings[name] = listener;
      await send('Runtime.addBinding', { name });
    },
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

/** Negro con un destello blanco de 0,2 segundos al principio de cada periodo. Chrome lo repite sin parar. */
async function createCameraFile(folder) {
  const file = join(folder, 'camera.y4m');
  const { width, height, rate, period } = CAMERA;
  await run('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', `color=black:s=${width}x${height}:r=${rate}:d=${period}`,
    '-vf', "drawbox=c=white:t=fill:enable='lt(t,0.2)'", '-pix_fmt', 'yuv420p', file,
  ]);
  return file;
}

/** Graba y devuelve lo que apunta la app falsa. */
async function record(folder) {
  const server = await serveDist();
  const chrome = await openChrome(folder, await createCameraFile(folder));
  const file = await open(options.output, 'w');
  try {
    let writing = Promise.resolve();
    let finish;
    const finished = new Promise((resolve, reject) => {
      finish = (failure) => (failure ? reject(new Error(failure)) : resolve());
      setTimeout(() => reject(new Error('La grabación no termina')), (seconds + 60) * 1000).unref();
    });
    finished.catch(() => {});
    await chrome.bind('fakeAppFinish', finish);
    await chrome.bind('fakeAppWrite', (payload) => {
      const { id, position, data } = JSON.parse(payload);
      const bytes = Buffer.from(data, 'base64');
      writing = writing.then(async () => {
        await file.write(bytes, 0, bytes.length, position);
        const event = JSON.stringify({ type: 'written', id, position });
        await chrome.evaluate(`fakeApp.emit('videoEvent', ${event})`);
      });
      writing.catch((error) => finish(error.message));
    });
    const settings = { driftPpm: Number(options.drift), hitSeconds, sampleRate: SAMPLE_RATE };
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${installFakeApp})(${JSON.stringify(settings)})`,
    });
    await chrome.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` });
    const score = Buffer.from(createScore()).toString('base64');
    const canvas = await chrome.evaluate(`(${startRecording})('${score}')`);
    console.log(`Grabando ${seconds} s, con la autopista a ${canvas}…`);
    await finished;
    return await chrome.evaluate('fakeApp.report');
  } finally {
    await file.close();
    await chrome.close();
    server.close();
  }
}

/** La hora de cada imagen, en segundos, tal como está escrita en el archivo. */
async function imageTimes() {
  const { stdout } = await run(
    'ffprobe',
    ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', options.output],
    { maxBuffer: 1 << 28 },
  );
  return stdout.trim().split('\n').map(parseFloat);
}

/**
 * La media de una parte de cada imagen: `YAVG` es el brillo y `VAVG`, lo rojo. `time` es la hora escrita en el archivo
 * y `ffmpegTime`, la que le da ffmpeg, que si hay horas repetidas deja de fiarse de ellas y las cambia.
 */
async function averages(times, crop, channel) {
  const { stdout } = await run(
    'ffmpeg',
    [
      '-v', 'error', '-i', options.output, '-map', '0:v', '-fps_mode', 'passthrough',
      '-vf', `crop=${crop},signalstats,metadata=print:key=lavfi.signalstats.${channel}:file=-`, '-f', 'null', '/dev/null',
    ],
    { maxBuffer: 1 << 28 },
  );
  const images = [...stdout.matchAll(/pts_time:(\S+)\s+lavfi\.signalstats\.\w+=(\S+)/g)];
  if (images.length !== times.length) throw new Error(`Hay ${times.length} imágenes y se leen ${images.length}`);
  return images.map(([, ffmpegTime, value], index) => ({
    time: times[index],
    ffmpegTime: Number(ffmpegTime),
    value: Number(value),
  }));
}

/** Las imágenes en las que la media cambia de golpe: sube si `direction` es 1 y baja si es -1. */
function jumps(images, direction) {
  const changes = images.slice(1).map((image, index) => ({
    ...image,
    size: (image.value - images[index].value) * direction,
  }));
  const threshold = Math.max(...changes.map(({ size }) => size)) / 2;
  return changes.filter(({ size }) => size > threshold);
}

/** Las horas a las que empieza cada clic. */
async function soundOnsets() {
  const { stdout } = await run(
    'ffmpeg',
    [
      '-v', 'error', '-i', options.output, '-map', '0:a', '-ac', '1',
      '-af', 'aresample=async=1:first_pts=0', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-',
    ],
    { encoding: 'buffer', maxBuffer: 1 << 30 },
  );
  const samples = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length));
  const onsets = [];
  let lastLoud = -Infinity;
  samples.forEach((sample, index) => {
    if (Math.abs(sample) < 0.3) return;
    if (index - lastLoud > SAMPLE_RATE / 2) onsets.push(index / SAMPLE_RATE);
    lastLoud = index;
  });
  return onsets;
}

const milliseconds = (value) => `${(value * 1000).toFixed(1)} ms`;

/** Comprueba el archivo y enseña las cifras. Devuelve lo que no cumple. */
async function measure({ from, clicks, cameraFlashes, frames }) {
  const failures = [];
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', options.output]);
  const { streams, format } = JSON.parse(stdout);
  const image = streams.find(({ codec_type }) => codec_type === 'video');
  const sound = streams.find(({ codec_type }) => codec_type === 'audio');
  console.log(`Archivo: ${options.output}, ${(format.size / 1e6).toFixed(1)} MB, ${format.duration} s`);
  console.log(`Imagen:  ${image?.codec_name}, ${image?.width}x${image?.height}, ${image?.nb_frames} imágenes, ${image?.duration} s`);
  console.log(`Sonido:  ${sound?.codec_name}, ${sound?.sample_rate} Hz, ${sound?.channels} canales, ${sound?.duration} s`);
  console.log(`Ritmo:   ${(image?.nb_frames / image?.duration).toFixed(1)} imágenes/s grabadas, ${(frames / seconds).toFixed(1)} pintadas`);
  if (image?.codec_name !== 'h264') failures.push('la imagen no es H.264');
  if (sound?.codec_name !== 'aac') failures.push('el sonido no es AAC');

  const times = await imageTimes();
  const repeated = times.filter((time, index) => time === times[index - 1]).length;
  console.log(`Horas:   ${repeated} imágenes con la misma hora que la anterior`);

  // El centro de la línea en la que caen los golpes. El bombo es naranja, y las rayas de compás, blancas.
  const flashes = jumps(await averages(times, 'iw/4:ih/3:iw*3/8:ih/2', 'VAVG'), -1);
  const onsets = await soundOnsets();
  if (flashes.length !== hitSeconds.length || onsets.length !== hitSeconds.length) {
    failures.push(`se esperaban ${hitSeconds.length} destellos y clics, y hay ${flashes.length} y ${onsets.length}`);
  } else {
    console.log('Destello menos clic, con la hora del archivo y con la que le da ffmpeg:');
    const errors = flashes.map(({ time, ffmpegTime }, index) => [time - onsets[index], ffmpegTime - onsets[index]]);
    errors.forEach(([inFile, inFfmpeg], index) => {
      const expected = clicks[index] - from;
      const late = milliseconds(onsets[index] - expected);
      console.log(`  ${expected.toFixed(2).padStart(6)} s: ${milliseconds(inFile)} | ${milliseconds(inFfmpeg)} (clic, a ${late} de su hora)`);
    });
    ['en el archivo', 'según ffmpeg'].forEach((reading, column) => {
      const first = errors[0][column];
      const last = errors.at(-1)[column];
      const worst = Math.max(...errors.map((error) => Math.abs(error[column])));
      console.log(`${reading}: primero ${milliseconds(first)}, último ${milliseconds(last)}, peor ${milliseconds(worst)}`);
      if (Math.max(Math.abs(first), Math.abs(last)) * 1000 > MAX_SOUND_ERROR) {
        failures.push(`${reading}, el destello y el clic se separan más de ${MAX_SOUND_ERROR} ms`);
      }
    });
  }

  // Con el centro del recuadro basta: ocupa el 24 % del ancho, con un margen del 2 %.
  const seen = jumps(await averages(times, 'iw/20:iw/20:iw*0.83:ih-iw*0.11', 'YAVG'), 1);
  // Cada uno con el más cercano: al principio y al final puede faltar alguno en el vídeo.
  const cameraErrors = seen.map(({ time }) =>
    cameraFlashes.map((flash) => time - (flash - from)).reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b)),
  );
  if (cameraErrors.length < Math.floor(seconds / CAMERA.period) - 1) failures.push('faltan destellos de la cámara');
  else {
    console.log(`Cámara, cada destello, en ms: ` + cameraErrors.map((error) => (error * 1000).toFixed(0)).join(' '));
    const sorted = cameraErrors.toSorted((a, b) => a - b);
    console.log(
      `Cámara:  ${sorted.length} destellos, de ${milliseconds(sorted[0])} a ${milliseconds(sorted.at(-1))} desde que los da`,
    );
    const far = sorted.filter((error) => Math.abs(error) * 1000 > MAX_CAMERA_ERROR).length;
    console.log(`         a más de ${MAX_CAMERA_ERROR} ms: ${far}`);
    if (far > sorted.length * MAX_FAR_CAMERA_PART) failures.push(`la cámara se separa más de ${MAX_CAMERA_ERROR} ms`);
  }
  return failures;
}

const folder = await mkdtemp(join(tmpdir(), 'trastazo-video-'));
try {
  const report = await record(folder);
  const failures = await measure(report);
  console.log(failures.length === 0 ? 'CUMPLE' : `NO CUMPLE: ${failures.join('; ')}`);
  process.exitCode = failures.length === 0 ? 0 : 1;
} finally {
  await rm(folder, { recursive: true, force: true });
}
