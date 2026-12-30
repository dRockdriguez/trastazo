import {
  AudioSample,
  AudioSampleSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { registerAacEncoder } from '@mediabunny/aac-encoder';

// Se ejecuta antes que la página. Mide las imágenes y graba la autopista cuando la app lo pide.
(() => {
  const ANCHO = 1920;
  const RITMO = 60;
  const LENTA_MS = 25;
  const emitir = (evento, datos) => window.__JUCE__.backend.emitEvent(evento, datos);

  let autopista = null;

  const boton = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
  const enMarcha = () => {
    const cuenta = document.querySelector('.count-in');
    return Boolean(document.querySelector('.game:not([hidden])') && boton('Pausar') && cuenta?.hidden);
  };

  let anterior = null;
  let imagenes = 0;
  let lentas = 0;
  let milisegundos = 0;
  let sigue = false;
  // Buscar los botones en cada imagen falsearía la medida.
  setInterval(() => {
    sigue = enMarcha();
  }, 200);
  requestAnimationFrame(function medir(ahora) {
    requestAnimationFrame(medir);
    if (!sigue) {
      anterior = null;
      return;
    }
    if (anterior !== null) {
      const intervalo = ahora - anterior;
      imagenes++;
      if (intervalo > LENTA_MS) lentas++;
      milisegundos += intervalo;
    }
    anterior = ahora;
    if (milisegundos < 500) return;
    emitir('medida', { imagenes, lentas, milisegundos });
    imagenes = lentas = milisegundos = 0;
  });

  let camara = null;
  let grabacion = null;

  const aBase64 = (datos) =>
    new Promise((listo) => {
      const lector = new FileReader();
      lector.addEventListener('load', () => listo(lector.result.slice(lector.result.indexOf(',') + 1)));
      lector.readAsDataURL(new Blob([datos]));
    });

  /** Enseña la cámara en una esquina de la autopista. Con `simular`, si no hay cámara pone una inventada. */
  async function encenderCamara(simular) {
    if (camara) return 'ya encendida';
    let imagen;
    let descripcion;
    try {
      if (!navigator.mediaDevices) throw new Error(`sin mediaDevices, contexto seguro: ${window.isSecureContext}`);
      imagen = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
      });
      const { width, height, frameRate } = imagen.getVideoTracks()[0].getSettings();
      descripcion = `${width}x${height} a ${Math.round(frameRate)}`;
    } catch (error) {
      if (!simular) throw error;
      descripcion = `simulada (${error})`;
      const inventada = document.createElement('canvas');
      inventada.width = 1280;
      inventada.height = 720;
      const dibujo = inventada.getContext('2d');
      setInterval(() => {
        dibujo.fillStyle = `hsl(${(performance.now() / 10) % 360} 80% 50%)`;
        dibujo.fillRect(0, 0, 1280, 720);
      }, 33);
      imagen = inventada.captureStream();
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = imagen;
    video.style.cssText = 'position:absolute;right:1rem;bottom:1rem;width:24%;border-radius:.5rem;z-index:5';
    document.querySelector('.view').append(video);
    await video.play();
    camara = video;
    return descripcion;
  }

  /** Colores distintos en el centro. Una copia vacía tiene uno. */
  function contarColores(datos) {
    const colores = new Set();
    for (let i = 0; i < datos.length; i += 404) colores.add((datos[i] << 16) | (datos[i + 1] << 8) | datos[i + 2]);
    return colores.size;
  }

  /** Prueba varias formas de copiar la autopista, para saber cuál falla. */
  function diagnosticar(lienzo, dibujo) {
    const leer = (contexto) => {
      const { width, height } = contexto.canvas;
      return contarColores(contexto.getImageData(width / 4, height / 4, width / 2, height / 2).data);
    };
    const copiar = (opciones) => {
      const otro = document.createElement('canvas');
      otro.width = 480;
      otro.height = 240;
      const contexto = otro.getContext('2d', opciones);
      contexto.drawImage(autopista, 0, 0, 480, 240);
      return leer(contexto);
    };
    const gl = autopista.getContext('webgl2');
    const datos = { perdido: gl.isContextLost(), tamano: `${autopista.width}x${autopista.height}` };
    datos.grafica = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
    const ancho = Math.floor(autopista.width / 2);
    const alto = Math.floor(autopista.height / 2);
    const puntos = new Uint8Array(ancho * alto * 4);
    gl.readPixels(ancho / 2, alto / 2, ancho, alto, gl.RGBA, gl.UNSIGNED_BYTE, puntos);
    datos.webgl = contarColores(puntos);
    datos.lienzo = leer(dibujo);
    datos.nuevo = copiar({});
    datos.memoria = copiar({ willReadFrequently: true });
    datos.url = autopista.toDataURL('image/jpeg').length;
    createImageBitmap(autopista)
      .then((mapa) => {
        const otro = document.createElement('canvas');
        otro.width = 480;
        otro.height = 240;
        const contexto = otro.getContext('2d');
        contexto.drawImage(mapa, 0, 0, 480, 240);
        datos.mapa = leer(contexto);
      })
      .catch((error) => {
        datos.mapa = String(error);
      })
      .finally(() => emitir('copia', { texto: JSON.stringify(datos) }));
  }

  async function empezar(frecuencia) {
    autopista = document.querySelector('.highway canvas');
    if (!autopista) throw new Error('No hay autopista a la vista');
    const lienzo = document.createElement('canvas');
    lienzo.width = ANCHO;
    lienzo.height = Math.round((ANCHO * autopista.height) / autopista.width / 2) * 2;
    const dibujo = lienzo.getContext('2d', { alpha: false });

    const medidas = { width: lienzo.width, height: lienzo.height };
    if (!(await canEncodeVideo('avc', medidas))) throw new Error('No se puede codificar en H.264');
    const aacPropio = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: frecuencia });
    if (!aacPropio) registerAacEncoder();

    let codificadas = 0;
    const imagen = new CanvasSource(lienzo, {
      codec: 'avc',
      bitrate: 10_000_000,
      latencyMode: 'realtime',
      onEncodedPacket: () => codificadas++,
    });
    const sonido = new AudioSampleSource({ codec: 'aac', bitrate: 192_000 });
    const salida = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(
        new WritableStream({
          async write({ data, position }) {
            emitir('trozo', { posicion: position, datos: await aBase64(data) });
          },
        }),
        { chunked: true, chunkSize: 1 << 20 },
      ),
    });
    salida.addVideoTrack(imagen, { frameRate: RITMO });
    salida.addAudioTrack(sonido);
    await salida.start();

    let activa = true;
    let inicio = null;
    let ultima = -Infinity;
    let copiadas = 0;
    let saltadas = 0;
    let esperando = 0;
    const fallar = (error) => {
      activa = false;
      emitir('grabacionFallida', { error: String(error) });
    };
    // Se pide después que la página, así que en cada imagen se ejecuta cuando la autopista ya está pintada.
    requestAnimationFrame(function copiar(ahora) {
      if (!activa) return;
      requestAnimationFrame(copiar);
      if (ahora - ultima < 1000 / RITMO - 2) return;
      inicio ??= ahora;
      ultima = ahora;
      if (esperando > 4) {
        saltadas++;
        return;
      }
      dibujo.drawImage(autopista, 0, 0, lienzo.width, lienzo.height);
      copiadas++;
      if (copiadas === 60) diagnosticar(lienzo, dibujo);
      if (camara?.videoWidth) {
        const ancho = lienzo.width * 0.24;
        const alto = (ancho * camara.videoHeight) / camara.videoWidth;
        dibujo.drawImage(camara, lienzo.width - ancho - 20, lienzo.height - alto - 20, ancho, alto);
      }
      esperando++;
      imagen.add((ahora - inicio) / 1000, 1 / RITMO).then(() => esperando--, fallar);
    });

    let muestras = 0;
    let sonidoPendiente = Promise.resolve();
    grabacion = {
      sonar(base64) {
        if (!activa) return;
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const muestra = new AudioSample({
          data: bytes,
          format: 'f32',
          numberOfChannels: 2,
          sampleRate: frecuencia,
          timestamp: muestras / frecuencia,
        });
        muestras += muestra.numberOfFrames;
        sonidoPendiente = sonidoPendiente.then(() => sonido.add(muestra)).then(() => muestra.close());
        sonidoPendiente.catch(fallar);
      },
      async parar() {
        if (!activa) return;
        activa = false;
        const espera = performance.now();
        await sonidoPendiente;
        await salida.finalize();
        const cierre = Math.round(performance.now() - espera);
        emitir('grabacionTerminada', { codificadas, detalle: `${saltadas} saltadas, cerrar ${cierre} ms, sonido ${(muestras / frecuencia).toFixed(1)} s` });
      },
    };
    emitir('grabacionEmpezada', { tipo: `H.264 y AAC ${aacPropio ? 'del sistema' : 'propio'}`, alto: lienzo.height });
  }

  async function abrirEjemplo(base64) {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const lista = new DataTransfer();
    lista.items.add(new File([bytes], 'demo.gp'));
    const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));
    const hasta = async (buscar) => {
      for (let i = 0; i < 300; i++) {
        const elemento = buscar();
        if (elemento) return elemento;
        await esperar(100);
      }
      throw new Error(`no aparece: ${buscar}`);
    };
    const selector = await hasta(() => document.querySelector('input[type=file]'));
    selector.files = lista.files;
    selector.dispatchEvent(new Event('change'));
    (await hasta(() => document.querySelector('input[name=played-track]:not(:disabled)'))).click();
    await esperar(300);
    boton('Tocar').click();
    await hasta(() => document.querySelector('.highway canvas'));
    await esperar(500);
    emitir('ejemploListo', {});
    // La canción de ejemplo es corta.
    setInterval(() => boton('Reproducir')?.click(), 300);
  }

  /** ¿Deja la ventana web ver el vídeo servido por la app, y saltar por él? */
  async function ver(url) {
    const video = document.createElement('video');
    video.muted = true;
    video.src = url;
    document.body.append(video);
    const pasa = (nombre) =>
      new Promise((bien, mal) => {
        video.addEventListener(nombre, bien, { once: true });
        video.addEventListener('error', () => mal(new Error(`${video.error?.code} ${video.error?.message}`)), { once: true });
        setTimeout(() => mal(new Error(`sin ${nombre}, red ${video.networkState}, listo ${video.readyState}`)), 15000);
      });
    await pasa('loadeddata');
    const salto = pasa('seeked');
    video.currentTime = video.duration - 1;
    await salto;
    return `se ve desde ${location.origin}, ${video.videoWidth}x${video.videoHeight}, ${video.duration.toFixed(1)} s, salta a ${video.currentTime.toFixed(1)}`;
  }

  window.prueba = {
    ver: (url) =>
      void ver(url).then(
        (texto) => emitir('visto', { texto }),
        (error) => emitir('visto', { texto: `NO SE VE: ${error}` }),
      ),
    encenderCamara(simular) {
      encenderCamara(simular).then(
        (descripcion) => emitir('camara', { descripcion }),
        (error) => emitir('camara', { error: String(error) }),
      );
    },
    empezar: (frecuencia) => empezar(frecuencia).catch((error) => emitir('grabacionFallida', { error: String(error) })),
    sonar: (base64) => grabacion?.sonar(base64),
    parar: () => grabacion?.parar().catch((error) => emitir('grabacionFallida', { error: String(error) })),
    abrirEjemplo: (datos) => {
      abrirEjemplo(datos).catch((error) => emitir('grabacionFallida', { error: String(error) }));
    },
  };
})();
