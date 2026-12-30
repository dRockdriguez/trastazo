# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`.

**Reparto:** la 1.2 va antes que los grupos 2 y 3. Después, el grupo 2 (página) y el 3 (motor) son independientes y se pueden hacer en paralelo. Dentro de cada uno, las tareas marcadas con ∥ no dependen de las demás de su grupo. El 4 necesita los dos.

David prueba en la 1.1, la 4.3 y la 4.4.

## 1. Antes de empezar

- [x] 1.1 **Prueba de David en su Mac:** el prototipo 004 cumple durante 5 minutos: 117,4 imágenes por segundo, 0,10 % de más de 25 ms, 0 cortes y 58,4 dentro del vídeo. Fue con la guitarra apagada, así que la medida con ToneGrid queda en la 4.3, y la de Windows, en la 4.4.
- [x] 1.2 Mensajes del vídeo: los ejemplos `video-commands.json` y `video-events.json` los entienden `VideoProtocol` y `video-bridge.ts`; uno mal formado o desconocido se ignora; sin la app no hay puente; al cargarse, la página manda `reset`.

## 2. Página

- [x] 2.1 ∥ `recording-times.ts`: entre 550 y 601 imágenes en 10 segundos con pantallas de 60, 120 y 144; una hora que no avanza no se graba; huecos con silencio y solapes recortados; a los 300 segundos, con un reloj que se adelanta 30 ms, 25 ms como mucho entre nota y sonido; con una cámara que llega 100 ms tarde, 50 ms como mucho; sin `captureTime`, según llega.
- [x] 2.2 ∥ `camera.ts`: pide la cámara sin sonido; lista y cambia de cámara apagando la anterior; apagar; avisa al desconectarse; distingue sin permiso, sin cámara y ocupada.
- [x] 2.3 ∥ `camera-frame.ts`: arrastrarlo a cualquier punto de la autopista, sin salirse; moverlo con el teclado; empieza abajo a la derecha; posición y ancho del 24 % para el vídeo.
- [x] 2.4 ∥ `video-encoder.ts`: instala Mediabunny, cargado solo al usarlo; lado mayor de 1920 y medidas pares; encaja la autopista con bandas si cambia la ventana; salta una imagen con más de 4 en espera; usa el AAC propio solo si falta el del sistema; no manda más de 4 trozos sin respuesta. Las licencias quedan en `ui/dist`. Lo que depende de WebCodecs se comprueba en la 4.1.
- [x] 2.5 Botón en el juego: apagado al abrir, sin pedir la cámara ni mandar nada; «Preparando…» hasta estar listo; elegir cámara; apagarlo quita el recuadro y la cámara, igual que volver a la preparación; avisos de permiso de cada sistema, sin cámara y ocupada, con la canción utilizable; desactivado y con el motivo sin WebCodecs o sin autopista; no existe en el navegador.
- [x] 2.6 `recorder.ts` y `playback-panel.ts`: empieza al reproducir, con la cuenta; copia el lienzo de la autopista después de pintarla; un vídeo de 5 segundos con cuenta de 2 y uno de 12 con tres vueltas de 4; saltar, volver al principio y cambiar la velocidad no la cortan; termina al pausar, al final de la canción, también minimizada, y al volver a la preparación; encenderlo en marcha no graba; aviso con 1:05 a los 65 segundos; botón y cámara bloqueados mientras graba.
- [x] 2.7 Fallos al grabar: al desconectarse la cámara o llegar `diskFull` o `writeFailed`, avisa, cierra el vídeo, apaga el botón, no manda ninguna orden a la canción y abre el vídeo cuando esta se para; desconectarse sin grabar solo avisa y apaga.
- [x] 2.8 `recorded-video.ts`: se abre al terminar, con el vídeo y los dos botones; guardar, cancelar, fallo al guardar y descartar; no se puede grabar otra vez hasta decidir, y después sí; `finishRequested` termina la grabación. Foco y teclado dentro de la vista.

## 3. Motor

- [x] 3.1 ∥ `OutputTap` y `AudioEngine`: lo copiado es idéntico a la salida, en estéreo y en mono, con canción, metrónomo, guitarra y cambios de volumen; una pista silenciada da silencio a los 20 ms; cada trozo lleva la hora de su primera muestra; los bloques en silencio también cuentan; apagado no copia; con la cola llena pierde y cuenta sin cambiar la salida; el hilo de audio no reserva memoria ni espera.
- [x] 3.2 ∥ `VideoFile`: escribe trozos en cualquier posición; vacía su carpeta al arrancar; con el disco lleno, simulado, suelta la reserva, guarda el trozo y avisa; sin sitio para la reserva, avisa y no graba; mover a la misma unidad y a otra, encima de uno que existe y a una carpeta sin permiso, donde conserva el original; descartar no deja nada.
- [x] 3.3 ∥ `VideoServer`: archivo entero y trozos con `Range` (200, 206 y 416) y `HEAD`; 404 con otra ruta; `no-store`; solo escucha en 127.0.0.1; un archivo de más de 4 GB no se carga en memoria; suelta el archivo al pedírselo y deja de responder al cerrarse.
- [x] 3.4 `VideoController`: `arm` enciende y apaga la copia; el sonido desde `from`, aunque `start` llegue 300 ms tarde; cambio de frecuencia; sin salida no manda sonido; `written`, `failed` y `ready`; guardar, cancelar, fallo y descartar; ignora un `id` antiguo; `reset` borra lo que hubiera.
- [x] 3.5 Cerrar la app, con la pregunta y el diálogo falsos: sin nada pendiente no pregunta; «Cancelar» sigue abierta; «Descartar» borra y cierra; «Guardar» mientras graba espera al vídeo y cierra al guardarlo; cancelar el diálogo o 10 segundos sin respuesta la dejan abierta.
- [x] 3.6 Unir en `Bridge`, `Main` y `Platform_*`: diálogo de guardar, pregunta de cierre, permiso de cámara de cada sistema e `Info.plist`. Son adaptadores sin test previo: se comprueba que compilan en los tres sistemas, que el `Info.plist` tiene `NSCameraUsageDescription` y `NSAllowsLocalNetworking`, comprobado en `app-mac.yml`, y que la prueba del instalador de Windows sigue pasando.

## 4. Comprobación

- [x] 4.1 Vídeo de verdad: un script abre la página en Chrome con una cámara simulada y una app falsa que da sonido, y graba 300 segundos con un destello y un clic cada 10. El MP4 tiene H.264 y AAC, y 25 ms como mucho entre destello y clic, en el primero y en el último (criterio 2).
- [x] 4.2 Recorrido, con lo que se puede comprobar sin David:
  - App abierta en Linux, sin el codificador, que allí no existe: la pregunta de cierre con sus tres respuestas, guardar en otra unidad, descartar sin dejar nada, y un vídeo viejo que se borra al abrirla (criterios 5 y 6).
  - Un disco de 20 MB lleno de verdad, a mano: guarda el trozo con la reserva y no estropea lo que hubiera en el destino (criterio 8).
  - En GitHub, con el prototipo 004 en Mac y en Windows: graba, la ventana web ve y adelanta el vídeo servido por la app, y no se queda ninguna copia (criterio 5). `app-mac.yml` y `app-windows.yml` compilan la app.
  - A 1440 por 820 y a 1000 por 700 el juego se ve sin desplazar la página. `README.md` al día, con macOS 13.3 y las licencias.
  - Queda para la 4.3 y la 4.4: cámara real, guardar y cerrar en la app completa de Mac y de Windows.
- [ ] 4.3 **Prueba de David, con el instrumento,** en su Mac:
  - El vídeo no recoge el micrófono de la cámara, otras ventanas ni los avisos del sistema (criterio 4).
  - Con el permiso de la cámara denegado, la app explica dónde activarlo y puede seguir tocando (criterio 7).
  - Tras grabar 5 minutos con ToneGrid, «Copiar medidas» da 59 imágenes por segundo o más y 0 cortes (criterio 9, Mac).
  - Las notas, sus manos y el sonido van a la vez, al principio y al final de ese vídeo.
- [ ] 4.4 **Prueba de David, con el instrumento,** pendiente de que tenga un PC con Windows: grabar 5 minutos con ToneGrid, con el mismo límite (criterio 9, Windows), y el aviso del permiso de la cámara.

La 4.3 y la 4.4 se quedan sin marcar: David cerró la issue el 30 de diciembre de 2026 sin que conste su resultado.
