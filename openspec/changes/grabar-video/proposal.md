# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/36

## Why

Quien practica con Trastazo no puede guardar cómo toca. Grabarse exige otro programa, que hay que ajustar para que recoja la autopista, la cámara y el sonido del plugin a la vez.

## What Changes

- **Botón «Grabar vídeo»** en el juego de la app, en Mac y en Windows. Empieza apagado. Al encenderlo se elige la cámara y el usuario se ve en un recuadro, que puede arrastrar a cualquier punto de la autopista.
- **Grabación** desde «Reproducir», con la cuenta atrás, hasta que se pausa, acaba la canción o se vuelve a la preparación. Un aviso muestra el tiempo. Al repetir un trozo se graban todas las vueltas.
- **Vídeo MP4** con la autopista, el recuadro y el mismo sonido que sale por la app.
- **Ver el vídeo** al terminar, con «Guardar», que deja elegir nombre y carpeta, y «Descartar», que lo elimina.
- **Avisos** si no hay permiso de cámara, se desconecta, se llena el disco o el sistema no puede grabar.
- **Al cerrar la app** con un vídeo sin guardar, pregunta. Si se cierra sola, ese vídeo se borra al volver a abrirla.

**Queda fuera:**

- Recortar o editar el vídeo, subirlo a redes y una lista de vídeos guardados.
- Grabar en la página de prueba del navegador.
- La batería electrónica, que la app aún no recibe: sus golpes no se oirán en el vídeo.
- Grabar en un macOS anterior al 13.3, que no puede crear el vídeo. El resto de la app funciona igual.

## Capabilities

### New Capabilities

- `grabacion-video`: grabar en vídeo la autopista, la cámara y el sonido mientras se toca, verlo y guardarlo o descartarlo.

### Modified Capabilities

Ninguna. Reproducir, pausar y los volúmenes no cambian. Que en el navegador no exista el botón va en la capacidad nueva.

## Impact

- `ui/src`: módulos nuevos de cámara, grabación y vista del vídeo; cambios pequeños en `playback-panel.ts`, `screen.ts` y `highway.ts`.
- `desktop/src`: copia de la salida en `AudioEngine`, archivo temporal, servidor local del vídeo, permiso de la cámara y pregunta al cerrar.
- `desktop/protocol`: mensajes nuevos del vídeo.
- `desktop/CMakeLists.txt`: permiso de cámara y red local en el `Info.plist`.
- Dependencias nuevas de `ui/`: `mediabunny` y `@mediabunny/aac-encoder` 1.66.8 (MPL-2.0; el segundo lleva dentro parte de FFmpeg).
- `README.md` y el resultado de `prototipos/004-grabar-video`.
- No cambia el formato de los ajustes. Nada se importa de `prototipos/`.
