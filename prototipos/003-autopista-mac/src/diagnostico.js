// Quita partes de la página de una en una para encontrar qué frena la autopista.
// Se ejecuta antes que la página y después de fluidez.js.
(() => {
  // Los textos que se envían a la app van sin acentos: en Linux llegan mal.
  const ASIENTO_MS = 1000;
  const FASE_MS = 7000;
  const gl = window.WebGL2RenderingContext?.prototype;
  const escalaReal = Object.getOwnPropertyDescriptor(Window.prototype, 'devicePixelRatio') ??
    Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');

  const quitar = { dibujo: false, luces: false, resolucion: false };
  let medirGrafica = false;
  let tiemposGrafica = [];
  let contexto = null;
  let sumando = false;

  if (gl) {
    for (const nombre of ['blendFunc', 'blendFuncSeparate']) {
      const original = gl[nombre];
      gl[nombre] = function (origen, destino, ...resto) {
        // Las luces se pintan sumando su color al fondo.
        sumando = destino === this.ONE;
        return original.call(this, origen, destino, ...resto);
      };
    }
    for (const nombre of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = gl[nombre];
      gl[nombre] = function (...datos) {
        contexto = this;
        if (quitar.dibujo || (quitar.luces && sumando && this.isEnabled(this.BLEND))) return;
        original.apply(this, datos);
      };
    }
  }
  Object.defineProperty(window, 'devicePixelRatio', {
    configurable: true,
    get: () => (quitar.resolucion ? 1 : escalaReal.get.call(window)),
  });

  // Leer un punto obliga a esperar a que la gráfica termine la imagen.
  const pedirImagen = window.requestAnimationFrame;
  window.requestAnimationFrame = (dibujar) =>
    pedirImagen((ahora) => {
      const inicio = performance.now();
      dibujar(ahora);
      if (!medirGrafica || !contexto) return;
      contexto.readPixels(0, 0, 1, 1, contexto.RGBA, contexto.UNSIGNED_BYTE, new Uint8Array(4));
      tiemposGrafica.push(performance.now() - inicio);
    });

  const emitir = (evento, datos) => window.__JUCE__?.backend.emitEvent(evento, datos);
  const esperar = (ms) => new Promise((listo) => setTimeout(listo, ms));
  const autopista = () => document.querySelector('.highway');
  const minimapa = (visible) => {
    const elemento = document.querySelector('.minimap');
    if (elemento) elemento.style.display = visible ? '' : 'none';
  };
  // La autopista solo mira la resolución al cambiar de tamaño.
  const resolucion = async (reducida) => {
    quitar.resolucion = reducida;
    autopista().style.width = 'calc(100% - 2px)';
    await esperar(100);
    autopista().style.width = '';
  };

  const FASES = [
    { nombre: 'normal', poner() {}, quitar() {} },
    { nombre: 'mitad de resolucion', poner: () => resolucion(true), quitar: () => resolucion(false) },
    { nombre: 'sin minimapa', poner: () => minimapa(false), quitar: () => minimapa(true) },
    { nombre: 'sin luces', poner: () => (quitar.luces = true), quitar: () => (quitar.luces = false) },
    { nombre: 'sin dibujar', poner: () => (quitar.dibujo = true), quitar: () => (quitar.dibujo = false) },
    {
      nombre: 'ni dibujo ni minimapa',
      poner() { quitar.dibujo = true; minimapa(false); },
      quitar() { quitar.dibujo = false; minimapa(true); },
    },
    {
      nombre: 'limite de WebKit',
      poner: () => emitir('ritmo', { pantalla: false }),
      quitar: () => emitir('ritmo', { pantalla: true }),
    },
    {
      nombre: 'esperando a la grafica',
      poner() { tiemposGrafica = []; medirGrafica = true; },
      quitar() { medirGrafica = false; },
    },
  ];

  const enMarcha = () => {
    const boton = document.querySelector('.controls button');
    if (boton?.textContent === 'Reproducir') boton.click();
  };

  async function diagnosticar() {
    if (!autopista()?.querySelector('canvas')) {
      emitir('diagnostico', { aviso: 'Abre una partitura y elige una pista antes.' });
      return;
    }
    for (const [indice, fase] of FASES.entries()) {
      emitir('diagnostico', { aviso: `Prueba ${indice + 1} de ${FASES.length}: ${fase.nombre}` });
      await fase.poner();
      enMarcha();
      await esperar(ASIENTO_MS);
      window.trastazoFluidez.reiniciar();
      for (let ms = 0; ms < FASE_MS; ms += 250) {
        enMarcha();
        await esperar(250);
      }
      const { milisegundos, imagenes, lentas, reparto } = window.trastazoFluidez.leer();
      await fase.quitar();
      let linea = `${fase.nombre}: ${((imagenes * 1000) / milisegundos).toFixed(1)} imagenes/s, ` +
        `${((lentas * 100) / imagenes).toFixed(1)} % lentas (${reparto})`;
      if (tiemposGrafica.length > 0) {
        const orden = tiemposGrafica.sort((a, b) => a - b);
        const en = (parte) => orden[Math.floor((orden.length - 1) * parte)].toFixed(1);
        linea += `; cada imagen ${en(0.5)} ms, las peores ${en(0.95)} ms`;
        tiemposGrafica = [];
      }
      emitir('diagnostico', { linea });
    }
    emitir('diagnostico', { terminado: true });
  }

  window.trastazoDiagnostico = () => void diagnosticar();
})();
