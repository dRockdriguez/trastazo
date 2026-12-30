// Se ejecuta antes que la página. Mide las imágenes y graba la autopista cuando la app lo pide.
(() => {
  const ANCHO = 1920;
  const RITMO = 60;
  const LENTA_MS = 25;
  const emitir = (evento, datos) => window.__JUCE__.backend.emitEvent(evento, datos);

  let autopista = null;
  /** Órdenes de dibujo de la autopista desde la última copia. */
  let dibujos = 0;
  const pedirContexto = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) {
    if (tipo === 'webgl2' && window.conservarDibujo) resto = [{ ...resto[0], preserveDrawingBuffer: true }];
    const contexto = pedirContexto.call(this, tipo, ...resto);
    if (tipo === 'webgl2' && contexto) {
      autopista = this;
      const dibujar = contexto.drawElements;
      contexto.drawElements = function (...datos) {
        dibujos++;
        dibujar.apply(this, datos);
      };
    }
    return contexto;
  };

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
  let grabadora = null;
  let envio = Promise.resolve();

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
    const gl = pedirContexto.call(autopista, 'webgl2');
    const datos = { dibujos, perdido: gl.isContextLost(), tamano: `${autopista.width}x${autopista.height}` };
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

  function empezar() {
    if (!autopista?.isConnected) throw new Error('No hay autopista a la vista');
    const lienzo = document.createElement('canvas');
    lienzo.width = ANCHO;
    lienzo.height = Math.round((ANCHO * autopista.height) / autopista.width / 2) * 2;
    // Dentro de la página, aunque no se vea: suelto, WebKit puede grabarlo vacío.
    lienzo.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:1px;opacity:.01;pointer-events:none';
    document.body.append(lienzo);
    const dibujo = lienzo.getContext('2d', { alpha: false });
    const tipo = ['video/mp4;codecs=avc1.64002A', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!tipo) throw new Error('No se puede grabar en MP4');
    const actual = new MediaRecorder(lienzo.captureStream(), { mimeType: tipo, videoBitsPerSecond: 10_000_000 });
    grabadora = actual;
    let ultima = -Infinity;
    let copiadas = 0;
    // Se pide después que la página, así que en cada imagen se ejecuta cuando la autopista ya está pintada.
    requestAnimationFrame(function copiar(ahora) {
      if (actual.state === 'inactive' && ultima > 0) return;
      requestAnimationFrame(copiar);
      if (ahora - ultima < 1000 / RITMO - 2) return;
      ultima = ahora;
      dibujo.drawImage(autopista, 0, 0, lienzo.width, lienzo.height);
      copiadas++;
      if (copiadas === 60) diagnosticar(lienzo, dibujo);
      dibujos = 0;
      if (!camara?.videoWidth) return;
      const ancho = lienzo.width * 0.24;
      const alto = (ancho * camara.videoHeight) / camara.videoWidth;
      dibujo.drawImage(camara, lienzo.width - ancho - 20, lienzo.height - alto - 20, ancho, alto);
    });
    actual.addEventListener('start', () => emitir('grabacionEmpezada', { tipo: actual.mimeType, alto: lienzo.height }));
    actual.addEventListener('error', (e) => emitir('grabacionFallida', { error: String(e.error ?? 'desconocido') }));
    actual.addEventListener('dataavailable', ({ data }) => {
      if (data.size === 0) return;
      envio = envio.then(
        () =>
          new Promise((listo) => {
            const lector = new FileReader();
            lector.addEventListener('load', () => {
              emitir('trozo', { datos: lector.result.slice(lector.result.indexOf(',') + 1) });
              listo();
            });
            lector.readAsDataURL(data);
          }),
      );
    });
    actual.addEventListener('stop', () => {
      lienzo.remove();
      envio = envio.then(() => emitir('grabacionTerminada', { copiadas }));
    });
    actual.start(250);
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

  window.prueba = {
    encenderCamara(simular) {
      encenderCamara(simular).then(
        (descripcion) => emitir('camara', { descripcion }),
        (error) => emitir('camara', { error: String(error) }),
      );
    },
    empezar() {
      try {
        empezar();
      } catch (error) {
        emitir('grabacionFallida', { error: String(error) });
      }
    },
    parar: () => grabadora?.stop(),
    abrirEjemplo: (datos) => {
      abrirEjemplo(datos).catch((error) => emitir('grabacionFallida', { error: String(error) }));
    },
  };
})();
