// Mide las imágenes por segundo de la autopista. Se ejecuta antes que la página.
(() => {
  const LENTA_MS = 25;
  const CADA_MS = 500;
  const pedirImagen = window.requestAnimationFrame.bind(window);

  let anterior = null;
  let ultimoEnvio = 0;
  let datos;
  let intervalos;
  const reiniciar = () => {
    datos = { milisegundos: 0, imagenes: 0, lentas: 0, peor: 0, trabajoPeor: 0 };
    intervalos = new Map();
    anterior = null;
  };
  reiniciar();

  // El texto del botón es lo único que dice desde fuera si la canción está en marcha.
  const enMarcha = () =>
    !document.hidden && document.querySelector('.controls button')?.textContent === 'Pausar';

  /** Los intervalos más frecuentes: dicen si la pantalla y la página van al mismo ritmo. */
  const reparto = () =>
    [...intervalos]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([ms, veces]) => `${ms} ms ${((veces * 100) / datos.imagenes).toFixed(1)} %`)
      .join(', ');

  function medir(ahora) {
    pedirImagen(medir);
    const reproduciendo = enMarcha();
    if (!reproduciendo) anterior = null;
    else {
      if (anterior !== null) {
        const intervalo = ahora - anterior;
        datos.milisegundos += intervalo;
        datos.imagenes++;
        const redondeado = Math.round(intervalo);
        intervalos.set(redondeado, (intervalos.get(redondeado) ?? 0) + 1);
        if (intervalo > LENTA_MS) datos.lentas++;
        datos.peor = Math.max(datos.peor, intervalo);
      }
      anterior = ahora;
    }

    if (ahora - ultimoEnvio < CADA_MS) return;
    ultimoEnvio = ahora;
    const lienzo = document.querySelector('.highway canvas');
    window.__JUCE__?.backend.emitEvent('fluidez', {
      ...datos,
      reproduciendo,
      reparto: reparto(),
      ancho: lienzo?.width ?? 0,
      alto: lienzo?.height ?? 0,
    });
  }
  pedirImagen(medir);

  // Lo que tarda la página en preparar cada imagen, sin contar lo que tarda la gráfica.
  window.requestAnimationFrame = (dibujar) =>
    pedirImagen((ahora) => {
      const inicio = performance.now();
      try {
        dibujar(ahora);
      } finally {
        if (anterior !== null) datos.trabajoPeor = Math.max(datos.trabajoPeor, performance.now() - inicio);
      }
    });

  window.trastazoFluidez = { reiniciar, leer: () => ({ ...datos, reparto: reparto() }) };
})();
