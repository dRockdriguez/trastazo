## Context

- `AudioEngine::audioDeviceIOCallbackWithContext` recibe la entrada limpia en el primer canal, antes del plugin. Solo la manda a `NoteFeed` con `listening`. `addInstrument` lleva la ganancia del instrumento con una rampa.
- `NoteDetector.cpp` ya tiene `normalisedDifference` (YIN con FFT), `Decimator` (baja a 48 kHz o menos) y `frequencyOf`. `hasNote` solo comprueba una nota pedida: no mide una frecuencia.
- El puente es `SoundCommand` (página → motor, `SoundProtocol`) y avisos que `SoundController::tick` manda cada 60 ms (`Bridge`). Los ejemplos compartidos están en `desktop/protocol/`.
- `DeviceSession` ya detecta la falta de entrada y de permiso, y `sound-notices.ts` ya tiene los textos.
- `Track.strings` trae las cuerdas al aire, de grave a aguda. `screen.ts` deja pasar espacio, Esc y las flechas cuando hay un `dialog[open]`.
- La entrada solo se abre si hay una salida elegida.

## Goals / Non-Goals

**Goals:** medir una frecuencia con 1 centésima; reutilizar el detector, el puente y los avisos; no tocar el reconocimiento de notas.

**Non-Goals:** lo que la issue deja fuera; guardar nada (ni marcas ni instrumento elegido).

## Decisions

### 1. C++ mide la frecuencia; la página decide todo lo demás

C++ solo manda `{ hz: número | null }`. La cuerda, las centésimas, «afinada» y las marcas van en `ui/`, puras y probadas con vitest. Alternativa descartada: decidirlo en el motor, que obligaría a mandarle la afinación y la cuerda fijada.

### 2. Medida de la frecuencia (C++)

- `desktop/src/TunerPitch.{h,cpp}`: función pura `(señal, frecuencia de muestreo) → Hz o nada`. Reutiliza `normalisedDifference` y `Decimator`; la primera sale del espacio anónimo de `NoteDetector.cpp` y se declara en `NoteDetector.h`, sin cambiar lo que hace.
- Ventana de unos 0,17 s (caben 5 periodos de un Si grave) y búsqueda entre 27 y 1000 Hz. Se toma el primer mínimo claro, para no confundir la octava, y se afina con interpolación parabólica.
- Si los tests no llegan a 1 centésima, primero interpolar sobre la diferencia sin normalizar y, después, medir el mínimo de un múltiplo del periodo y dividir.
- Esa medida es la gruesa. Después se busca el pico del primer parcial entre −60 y +30 centésimas de ella (ventana Blackman-Harris), para que la rigidez de la cuerda no suba la lectura. Si ahí no hay un parcial, vale la gruesa. Si no suena nada en f, 3f, 5f ni 7f y sí en 2f, se devuelve 2f.
- Silencio y ruido: la ventana entera necesita un RMS de 0,004 y cada uno de sus 4 trozos (42 ms, más que un periodo del Si grave) el 25 % de ese nivel; con la ventana a medio llenar, el primer periodo ha de traer al menos 0,8 de la energía del siguiente. Aperiodicidad máxima: 0,25. **No salen de un prototipo:** se ajustan con señales sintéticas y los confirma David con el instrumento. Los límites de 1 y 3 centésimas y 0,3 s vienen de la issue.

### 3. Entrada y silencio (C++)

- `desktop/src/Tuner.{h,cpp}`, miembro de `AudioEngine` (`engine.tuner()`, como `engine.song()`). El hilo de audio solo copia muestras en una cola `juce::AbstractFifo` reservada de antemano, sin reservar ni esperar. El hilo de mensajes la vacía en `tick`, guarda los últimos 0,17 s y mide. No hace falta otro hilo.
- Al abrir se descarta lo que hubiera en la cola; al cambiar la frecuencia del aparato se empieza de cero; sin muestras nuevas, el resultado es «nada».
- Recibe la entrada con el afinador abierto, esté o no encendida la guitarra, antes del plugin y de los volúmenes.
- Mientras está abierto, la ganancia del instrumento es 0 (`listening && !abierto`), con la rampa de siempre. `listening` no cambia, así que al cerrar todo vuelve solo. El plugin sigue procesando, como con la guitarra apagada.
- El monitor directo de la propia interfaz no pasa por la app y no se puede silenciar.
- Los dos archivos nuevos se añaden a `core_sources` en `desktop/CMakeLists.txt`.

### 4. Puente (C++ y `ui/`)

- Orden `{ type: 'setTunerOpen', open }` (`SoundProtocol`, `sound-commands.json`, `sound-bridge.ts`).
- Aviso `tunerReading` `{ hz }`, con un ejemplo nuevo en `desktop/protocol/`. Solo se manda con el afinador abierto, en cada `tick`; sin entrada, `null`.
- `onState` manda también `setTunerOpen` con `false`: si la página se recarga, la app no se queda muda.

### 5. Cuerdas y centésimas (`ui/src/tuning.ts`)

- Afinación: la de la pista elegida si es de guitarra o bajo; si no, guitarra (40 45 50 55 59 64) o bajo (28 33 38 43). Guitarra es la primera opción.
- La de la pista se usa sin la cejilla.
- Cuerda: la fijada o, sin fijar, la más cercana en centésimas. `1200 · log2(hz / objetivo)`.
- Las centésimas se redondean a entero antes de decidir y de mostrar, para que el número y el texto no se contradigan: |c| ≤ 3 «Afinada»; si no, c < 0 «Tensa» y c > 0 «Afloja».
- Lo que se muestra es la mediana de las últimas 3 medidas, para que la aguja no baile; la primera sale enseguida y `null` la reinicia.

### 6. El afinador (`ui/src/tuner.ts`)

- `<dialog>` modal, como `recorded-video.ts`: se abre encima, no cambia de pantalla, Esc lo cierra y los atajos del juego no actúan. El evento `close` manda `setTunerOpen: false`.
- Botón «Afinar» en la preparación, junto a «Sonido», y en la cabecera del juego; en el juego llama antes a `playback.pause()`. Solo se crea con puente, así que en el navegador no existe.
- Muestra las cuerdas numeradas de aguda (1.ª) a grave, con nombres en español; cada una es un botón que la fija, y al pulsarlo otra vez la suelta.
- Aguja de −50 a +50 centésimas, que se queda en el extremo si se pasa; el número sí es el real. Sin medida, ni nota ni aguja.
- Una cuerda afinada queda con color y «✓ Afinada». Si vuelve a sonar desafinada, se le quita: la marca dice cómo está. Al cerrar el afinador se borran todas.
- Con `canListen` falso muestra los textos de `sound-notices.ts` de entrada, salida, permiso y aparato que no se abre (`chooseDevices`, `chooseInput`, `chooseOutput`, `permissionDenied`, `inputMissing`, `outputMissing`, `deviceFailed`).

### 7. Cómo se comprueba cada criterio

| Criterio | Verificación |
| --- | --- |
| 1 Botón y vuelta | vitest de pantallas con la app falsa y con la página sin puente |
| 2 Afinación | vitest de `tuning.ts` y del diálogo |
| 3 Cada cuerda ±1 semitono | C++: señales con armónicos, medidas a 1 centésima; vitest: esas frecuencias dan la cuerda correcta |
| 4 Exactitud | C++ con señales conocidas a 44,1, 48 y 96 kHz, de 29,14 a 349,23 Hz, también con el fundamental débil |
| 5 3 y 5 centésimas | vitest de `tuning.ts` |
| 6 Cuerda fijada | vitest |
| 7 0,3 s, silencio y ruido | C++ con el motor y bloques de 64 muestras, `tick` cada 60 ms; silencio y ruido blanco dan `null`; vitest: la aguja cambia al llegar la medida |
| 8 Plugin y volumen | C++: mismas medidas sin plugin, con `HalfGain` y con volúmenes 0 y 100 |
| 9 Guitarra apagada y silencio | C++: mide con `listening` falso y la salida no lleva el instrumento; al cerrar, como antes |
| 10 Sin entrada o permiso | vitest con estados de sonido; C++: `hz` nulo sin entrada |
| 11 Navegador | vitest sin puente |
| 12 Instrumento | David |

## Risks / Trade-offs

- [La cuerda real no es perfectamente armónica y el ataque suena algo alto] → La mediana lo suaviza; lo confirma David.
- [El zumbido de la red (50 Hz) se marca como nota si llega al nivel mínimo, y con señales sintéticas hace oscilar la lectura en el Mi1 y el La1 del bajo (hasta ±40 centésimas), aunque sea débil] → Lo confirma David. Si la aguja baila, alargar la ventana en las graves o restar el zumbido.
- [Con muy poco nivel de entrada no marca nada] → El medidor de entrada del panel Sonido lo enseña; se ajusta el umbral.
- [Con un Si grave, 0,17 s de ventana más 60 ms de `tick` deja poco margen] → Unos 0,23 s; lo fija el test del criterio 7.

## Migration Plan

Sin datos que migrar. Se revierte quitando el cambio.

## Open Questions

Ninguna que bloquee.
