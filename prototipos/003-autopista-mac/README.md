# 003: autopista en el Mac

## Pregunta

¿Va fluida la autopista de notas dentro de una ventana de JUCE en el Mac de David, mientras toca con ToneGrid y sin que aparezcan cortes?

## Límite

Medido durante 5 minutos de canción en marcha, con David tocando a la vez.

| Medida | Límite | Origen |
| --- | --- | --- |
| Imágenes por segundo, de media | ≥ 59 | diseño técnico: 60 estables; el margen de 1 es propuesta |
| Imágenes que tardan más de 25 ms en llegar | ≤ 1 % | propuesta: pasar de 25 ms es saltarse al menos una |
| Cortes de audio | 0 | prototipo 002 |

Si falla la fluidez, el diseño prevé pasar a Electron.

**No responde** a si la autopista va a compás con el audio, porque aún se mueve con el reloj de la página y no con el del motor. Tampoco a cómo suena la canción ni a si va fluida en un Mac más lento.

## Cómo funciona

- La app muestra `ui/` tal como está en el repositorio, en la ventana web de JUCE (WebKit en Mac).
- `src/fluidez.js` se carga antes que la página y mide el tiempo entre imágenes, solo con la canción en marcha y la ventana a la vista.
- «Ritmo de la pantalla» quita el límite de unas 60 imágenes por segundo que WebKit pone a las páginas. Usa funciones privadas de WebKit (`src/Ritmo_mac.mm`).
- «Diagnóstico» quita partes de la página de una en una, 8 segundos cada una, para ver qué la frena (`src/diagnostico.js`).
- El audio es el del [prototipo 002](../002-audio-plugin/README.md): usa el mismo `Motor.h`.

```bash
(cd ../../ui && npm ci && npm run build)
node --test pruebas/fluidez.test.mjs
cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build build
```

GitHub genera la app para Mac en cada pull request que toque esta carpeta (flujo `Prototipo 003`).

## Prueba en el Mac

1. Conecta el cargador o quita el modo de bajo consumo: con él, macOS baja las imágenes por segundo de las ventanas web.
2. Pulsa «Audio...» y elige la interfaz como entrada y salida, con 64 muestras.
3. Carga ToneGrid y marca «Escuchar».
4. Abre una partitura, elige pista y pon la ventana a pantalla completa.
5. Pulsa «Prueba de 5 minutos», luego «Reproducir», y toca. La cuenta solo avanza con la canción en marcha: si se acaba, vuelve a ponerla o repite un trozo.
6. Pulsa «Copiar resultado».

## Resultado

Pendiente de la prueba de David.
