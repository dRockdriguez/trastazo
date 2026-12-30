# Design

## Context

La página pinta la autopista con WebGL dentro de la ventana web de JUCE, y `now()` da la hora del audio que se está oyendo (`AudioClock`, `song-clock.ts`). `AudioEngine` mezcla canción e instrumento y aplica el principal en `writeOutput`. Todo se habla con mensajes de `SoundProtocol`. Motivación y alcance: ver `proposal.md`.

`prototipos/004-grabar-video` graba con el mismo método, pero **aún no tiene ninguna medida válida**: las pruebas de GitHub anteriores cogían un lienzo que no era el de la autopista, y la de la versión con WebCodecs está pendiente, igual que la de David. Es la tarea 1.1. Los límites de 59 imágenes y 0 cortes son de la issue. El de 55 dentro del vídeo es la propuesta del prototipo.

## Goals / Non-Goals

**Goals:**

- Que Mac y Windows compartan casi todo: lo que se puede, va en la página.
- Que imagen y sonido usen una sola hora, la del audio.
- Que lo propio de la página y lo del motor se puedan hacer y probar por separado.

**Non-Goals:**

- Grabar la ventana o la pantalla: pediría otro permiso, que macOS repite.
- Recordar la cámara o el sitio del recuadro al cerrar la app: la issue no lo pide y cambiaría los ajustes.

## Decisions

### Imagen

- `Highway` da su lienzo (`canvas`). `playback-panel.ts` avisa al grabador justo después de `highway.draw`, en la misma imagen, porque WebGL no conserva el dibujo. Buscar el lienzo por la página fue el fallo de la primera versión del prototipo.
- Se copian la autopista y la cámara a un lienzo con el lado mayor de 1920 y medidas pares, y se codifica en H.264 con WebCodecs: 10 Mbit/s, `latencyMode: 'realtime'`. Si hay más de 4 imágenes esperando, se salta una.
- El tamaño se fija al empezar. Si cambia la ventana, la autopista se encaja entera, con bandas, y el recuadro de la cámara va respecto a ella, no al vídeo entero.
- **Ritmo:** 60 por segundo como mucho, con una cuenta de cuándo toca la siguiente. Comparar con la última, como el prototipo, daría 48 en una pantalla de 144. A Mediabunny no se le dice el ritmo, porque entonces cambia las horas y deja dos imágenes en la misma.
- [Mediabunny](https://mediabunny.dev) 1.66.8 crea el MP4 (`fastStart: false`, trozos de 1 MB). `@mediabunny/aac-encoder` se usa solo si el sistema no codifica AAC. Los dos se cargan con `import()` al encender el botón, que es también cuando se prepara la codificación. Hasta que termina, el botón dice «Preparando…» y no se puede pulsar.

Alternativa: `MediaRecorder`. Se descarta porque no deja poner la hora a cada imagen y a cada trozo de sonido.

### Sonido

- `OutputTap`: una cola sin bloqueos, reservada de antemano, con 2 segundos de estéreo. El motor copia en ella lo que deja `writeOutput`, con la hora de `beginBlock`. Se copia antes de contar si el bloque ha tardado, para que «Copiar medidas» lo incluya. También se apuntan los bloques que salen en silencio. Si no cabe, se pierde ese trozo y se cuenta; nunca espera.
- Con el botón encendido, el hilo de mensajes la vacía cada 60 ms y guarda el último medio segundo. Así, al empezar no falta el principio aunque la orden tarde en llegar.
- El sonido va a la página en base64, con la hora en la que se oye su primera muestra. Va siempre a 48000 Hz: si la salida va a otra frecuencia, se convierte en el hilo de mensajes. Así la página abre la codificación al empezar, sin esperar al primer sonido, y si le llega otra frecuencia la ignora.

### Una sola hora

- El cero del vídeo es `now()` al pulsar «Reproducir». Cada imagen lleva `now()` al pintarla, que es la hora con la que se han colocado las notas; cada trozo de sonido, la suya. No hay dos relojes, así que no hay deriva.
- Una imagen cuya hora no avanza no se graba. Un hueco del sonido se rellena con silencio, y lo que se solapa se recorta. Mientras se graba, el silencio espera 2,5 s, porque la cola del motor guarda 2 y ese sonido aún puede llegar.
- **Final:** al pausar, la hora en la que la orden toma efecto más 20 ms, lo que tarda en apagarse el sonido. Al acabar la canción, su último instante. Al sonido que falte se le espera 2,5 s como mucho, o 0,5 s si hacía más de 2,5 que no llegaba ninguno, porque entonces no hay salida. El final se comprueba también al llegar sonido, porque con la ventana minimizada no se pintan imágenes.
- **Cámara:** `requestVideoFrameCallback` da `captureTime` en algunos sistemas. Con él se sabe el retraso, y la autopista se guarda hasta 150 ms en unos pocos lienzos para juntarla con la imagen de la cámara de su momento. Al terminar se graban las que esperaban, salvo si la cámara ya está apagada. Sin `captureTime` se graba según llega.

Los límites de sincronía **son propuestas, no medidas**: 25 ms entre notas y sonido son los 10 ms que ya se admiten entre autopista y sonido, más casi una imagen; 50 ms para la cámara son una imagen suya (33) más una de la autopista (17), cerca de los 45 ms desde los que se empieza a notar un sonido adelantado según la UIT (BT.1359).

### Mensajes

`VideoProtocol` en el motor y `video-bridge.ts` en la página, aparte de los del sonido. Los ejemplos van en `desktop/protocol/video-commands.json` y `video-events.json`, que leen los dos lados.

| De la página (`videoCommand`) | Otros campos |
| --- | --- |
| `reset` | Al cargarse la página: borra lo que hubiera |
| `arm` | `on: boolean`, según el botón |
| `start` | `id: number`, `from: number` en la hora del motor |
| `write` | `id`, `position: number`, `data: string` en base64 |
| `finish`, `save`, `discard` | `id` |

| De la app (`videoEvent`) | Otros campos |
| --- | --- |
| `sound` | `seconds`, `sampleRate`, `data`: estéreo intercalado, float de 32 bits, en base64 |
| `written` | `id`, `position`: la página no manda más de 4 trozos sin respuesta |
| `failed` | `id`, `reason: 'diskFull' \| 'writeFailed'` |
| `ready` | `id`, `url` del vídeo |
| `saved`, `saveCancelled`, `saveFailed`, `discarded` | `id` |
| `finishRequested` | Al elegir «Guardar» en la pregunta de cierre mientras se graba |

### Archivo

- `VideoFile` escribe en una carpeta propia, `~/Library/Caches/trastazo/video` o `%LOCALAPPDATA%\trastazo\video`, que se vacía al arrancar. JUCE no deja abrir la app dos veces, así que no se borra la grabación de otra.
- **Disco lleno:** al empezar escribe una reserva de 16 MB. Si falla una escritura, la suelta, repite el trozo y avisa; la página deja de grabar y cierra el MP4 con ese espacio. El índice de una hora ocupa unos 5 MB, según una cuenta y no una medida. Si ni la reserva cabe al empezar, avisa y no graba.
- **Guardar:** diálogo del sistema, con aviso si el archivo ya existe y `.mp4` si falta. El vídeo se mueve fuera del hilo de mensajes, porque a otro disco es una copia. El original se borra solo cuando la copia está entera. Antes, el servidor suelta el archivo: Windows no deja mover uno abierto.
- **Descartar** borra el archivo, sin papelera.

### Ver el vídeo

`VideoServer`: HTTP en 127.0.0.1, en un puerto libre, con una ruta al azar de 128 bits y `Range`. Solo existe mientras hay un vídeo por decidir y solo sirve ese. Responde con `Cache-Control: no-store`, para que la ventana web no deje una copia en su caché.

- En Mac, `NSAllowsLocalNetworking` en el `Info.plist` (`PLIST_TO_MERGE`).
- Alternativa: el proveedor de recursos de JUCE. Se descarta porque mete el archivo entero en memoria.

### Permiso de la cámara

- Mac: `NSCameraUsageDescription`. Además del permiso de macOS, WebKit pregunta por su cuenta cada vez que se abre la página, porque JUCE no responde a esa petición. `Platform_mac.mm` añade la respuesta (`requestMediaCapturePermissionForOrigin`), solo para la cámara y para nuestra página.
- Windows: WebView2 también pregunta y recuerda un «no», que no se quita en Configuración. JUCE no da acceso a esa petición. Se prueba a evitarla con `--auto-accept-camera-and-microphone-capture`, **añadido** a `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` sin quitar lo que tuviera, porque la prueba del instalador la usa.
- Según el error de `getUserMedia`, el aviso es de permiso, de que no hay cámara o de que está ocupada. En Windows, el de ocupada dice también dónde se da el permiso, porque puede ser eso.

### Cerrar la app

`systemRequestedQuit` pregunta a `VideoController` si hay algo pendiente. La pregunta es una ventana del sistema con «Guardar», «Descartar» y «Cancelar». Mientras tanto se sigue grabando. Con «Guardar» se manda `finishRequested`, se espera al vídeo y se abre el diálogo. Si la página no responde en 10 s, la app sigue abierta.

### Piezas

| Página | Qué hace |
| --- | --- |
| `video-bridge.ts` | Mensajes con la app |
| `camera.ts`, `camera-frame.ts` | Pedir, elegir y apagar la cámara; recuadro y su sitio |
| `recording-times.ts` | Cálculo puro: ritmo, horas, silencio, recortes y retraso de la cámara |
| `recorder.ts` | Estados: apagado, preparando, listo, grabando, cerrando, por decidir |
| `video-encoder.ts` | Lo único que toca Mediabunny y WebCodecs |
| `recorded-video.ts` | Vista con «Guardar» y «Descartar» |

| Motor | Qué hace |
| --- | --- |
| `OutputTap` | Copia de la salida |
| `VideoProtocol`, `VideoController` | Mensajes y estado del vídeo |
| `VideoFile`, `VideoServer` | Archivo temporal y vídeo por HTTP |

`Environment` recibe la cámara y el codificador, que en los tests son falsos.

### Supuestos menores

- La cámara se pide primero sin elegir, porque el sistema no da los nombres hasta tener permiso. Después se ofrece la lista. Mientras la app está abierta se recuerdan la cámara y el sitio del recuadro, que empieza abajo a la derecha.
- La cámara no se ve como en un espejo, ni en el recuadro ni en el vídeo.
- El número de la cuenta atrás, el compás y los paneles no salen en el vídeo: la issue solo nombra la autopista, la cámara y el sonido. Los clics de la cuenta sí se oyen.
- La grabación acaba con el último compás, así que la cola de las últimas notas se corta.
- Tras un fallo de cámara o de disco, el botón se apaga. Sin autopista en 3D no se puede usar.
- Al volver a la preparación mientras se graba, el vídeo se abre encima de ella.

## Risks / Trade-offs

- [Grabar puede frenar la autopista o cortar el audio] → Se mide antes de nada, en la 1.1. Si no cumple, se para y se pregunta a David.
- [David no tiene ahora un PC con Windows] → Allí, la cámara, la codificación y las medidas quedan sin probar con aparatos reales. La casilla 9 sigue abierta hasta que pueda.
- [El vídeo suena por la salida del sistema, no por la elegida en Trastazo, porque lo reproduce la ventana web. En Windows, con la interfaz en modo exclusivo, puede no oírse por ella] → El archivo no cambia. Pasarlo por el motor sería otra función. Falta que David diga si le basta.
- [WebView2 puede bloquear o preguntar por el acceso a 127.0.0.1] → Se comprueba en GitHub en la 4.2. Si pasa, se desactiva esa comprobación con el mismo argumento de arranque.
- [El argumento que evita la pregunta de WebView2 puede no funcionar] → Entonces se deja la pregunta y el aviso de Windows lo menciona.
- [Guardar copias de la autopista cuesta gráfica] → Es una copia más por imagen. Si la 4.3 no cumple, se quita y se revisa el límite de la cámara.
- [WebKit puede no dar `captureTime`] → La cámara va con su retraso. David lo juzga en la 4.3.
- [`@mediabunny/aac-encoder` lleva parte de FFmpeg] → Se incluyen sus licencias en la app y se nombran en el `README.md`.
- [La ventana web podría guardar el vídeo en su caché] → `no-store`, y en la 4.2 se busca en el disco después de descartar.
