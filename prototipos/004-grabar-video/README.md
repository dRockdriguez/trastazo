# 004: grabar en vídeo mientras se toca

Para la [issue 36](https://github.com/dRockdriguez/trastazo/issues/36).

## Pregunta

¿Se puede grabar la autopista, la cámara y el sonido durante 5 minutos, con David tocando con ToneGrid, sin que la autopista vaya peor ni haya cortes, en Mac y en Windows?

## Límite

Medido durante 300 segundos de canción en marcha, grabando. Antes se miden 60 segundos sin grabar, para comparar.

| Medida | Límite | Origen |
| --- | --- | --- |
| Imágenes por segundo de la autopista, de media | ≥ 59 | issue 36 |
| Imágenes que tardan más de 25 ms en llegar | ≤ 1 % | prototipo 003 |
| Cortes de audio | 0 | issue 36. Suma los bloques que el sistema da por perdidos y los que tardan más de lo que duran |
| Imágenes por segundo de la autopista dentro del vídeo | ≥ 55 | propuesta: se graba a 60 y se admite perder alguna |

**No responde** a si la imagen y el sonido quedan a la vez, a qué pasa si se desconecta la cámara o se llena el disco, ni a si va igual en un ordenador más lento.

## Cómo funciona

Es la app de `desktop/`, con una barra encima para la prueba. Vale para Mac y para Windows, porque casi todo lo hace la página:

- La página pide la cámara, copia en cada imagen la autopista y la cámara a un lienzo de 1920 de ancho, y lo codifica en H.264 con `VideoEncoder`. Así no hace falta el permiso para grabar la pantalla.
- El motor se lleva el sonido que sale por los altavoces y se lo manda a la página, que lo codifica en AAC.
- [Mediabunny](https://mediabunny.dev) junta los dos en un MP4, que la app va escribiendo en el disco.

`CMakeLists.txt` compila los archivos de `desktop/src` y añade a una copia de `AudioEngine.cpp` una línea que se lleva el sonido. Usa una copia de los ajustes de la app, así que aparecen la interfaz y el plugin que ya estaban elegidos.

Antes de compilar: `npm ci && npm run build` en `ui/` y en esta carpeta.

GitHub genera la app en cada cambio de esta carpeta (flujo `Prototipo 004`) y hace una prueba corta con una cámara simulada.

La app para Mac es solo para Apple Silicon.

## Prueba

Una vez en el Mac y otra en el PC con Windows.

1. Conecta el cargador y cierra Trastazo si está abierta.
2. Abre la app de prueba y comprueba que están tu interfaz y ToneGrid. Abre una partitura, elige pista, pulsa «Tocar» y enciende «Escuchar mi guitarra».
3. Pulsa «Empezar la prueba» y acepta el permiso de la cámara.
4. Pulsa «Reproducir» y toca. Dura 6 minutos de canción: si se acaba, vuelve a ponerla o repite un trozo.
5. Al terminar, pulsa «Copiar resultado» y mira el vídeo con «Abrir la carpeta».

## Resultado

Pendiente de la prueba de David.
