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

**Cumple** (28 de diciembre de 2026), después de quitar el límite de ritmo de WebKit.

Equipo: MacBook Pro con M1 Pro y pantalla ProMotion, macOS 27.2.1, M-Audio («USB AUDIO CODEC») a 44100 Hz con 64 muestras, ToneGrid 1.1.89 (AU) y la autopista a 3456x1128.

| Medida | Límite | Con el límite de WebKit | Sin él |
| --- | --- | --- | --- |
| Imágenes por segundo, de media | ≥ 59 | 56,2 | 120,0 |
| Imágenes de más de 25 ms | ≤ 1 % | 16,91 % | 0,01 % (2 de 35993) |
| Cortes de audio | 0 | 0 | 0 |

**Corrección posterior:** esos «0 cortes» solo cuentan los bloques que tardaron más de lo que duran. No incluyen los que CoreAudio da por perdidos, porque en Mac `getXRunCount` de JUCE 9.0.7 devuelve siempre -1. La app de escritorio sí los cuenta y repite la prueba de 5 minutos.

La primera medida usó Neurontube y David cambió de plugin a mitad, así que no es comparable del todo. Otras dos medidas más cortas, también con el límite puesto, lo confirman: 52,3 imágenes por segundo con la pantalla a 120 Hz y 30,0 a 60 Hz.

**Qué no era:** ni la ventana del plugin, ni la gráfica (cada imagen le cuesta 2 ms), ni el minimapa o las luces: el diagnóstico da 120 con y sin ellos.

**Qué no está claro:** por qué WebKit iba a tirones con su límite. En el diagnóstico, volver a ponerlo con la página ya abierta no cambió nada, así que no hay una comparación limpia entre las dos opciones en la misma sesión.

## Decisión

Seguir con la ventana web de JUCE. No hace falta Electron.

## Para la spec

- Quitar el límite de WebKit al abrir la ventana (`PreferPageRenderingUpdatesNear60FPSEnabled`). Es una función privada: puede desaparecer en otra versión de macOS y no vale para el App Store. Si no está, la app tiene que seguir funcionando.
- La interfaz de `ui/` funciona dentro de la app sin cambios.
- Elegir la interfaz de audio y recordarla: por defecto macOS da el micrófono y los altavoces del Mac, que se acoplan.
- Cargar un plugin para la ventana un momento: no hacerlo con la canción en marcha.
- Tocar con ToneGrid y la autopista a la vez usó como mucho el 25 % del tiempo de audio.
