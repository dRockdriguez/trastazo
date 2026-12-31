# Tasks

Cada tarea se hace con TDD (rojo, verde, limpiar), comportamiento a comportamiento. «C n» es el criterio n de la issue. Motor: `cmake --build desktop/build --target TrastazoTests` y `ctest --test-dir desktop/build`. Página: `npm test`, `npm run lint` y `npm run build` en `ui/`. Solo las tareas 4.2 a 4.4 exigen que David pruebe con la batería.

## 1. Motor: juzgar y sonar

Archivos: `desktop/src/DrumJudge.{h,cpp}` (nuevos), `NoteFeed.h`, `NoteChecker.{h,cpp}`, `Transport.{h,cpp}`, `SongPlayer.{h,cpp}`, `AudioClock.{h,cpp}`, `AudioEngine.{h,cpp}`, `desktop/CMakeLists.txt`; tests `DrumJudgeTests.cpp` (nuevo), `NoteCheckerTests.cpp`, `NoteFeedTests.cpp`, `TransportTests.cpp`, `SongPlayerTests.cpp`, `AudioClockTests.cpp`, `AudioEngineTests.cpp`, `BankSynthTests.cpp`.

- [x] 1.1 `DrumJudge`, acierto y fallo: pieza correcta a ±140 ms acierto; otra pieza, nada o 160 ms fallo; al 50 % el margen sigue en 150 ms reales; el golpe guardado antes de publicarse la nota; el fallo sale pasado el margen. Sin fuerza en la interfaz. (C4)
- [x] 1.2 `DrumJudge`, reparto: un golpe vale para una nota y va a la más antigua; bombo, caja y charles a la vez cuentan por separado (falta la caja: 2 y 1); charles cerrado y abierto son la misma clase y el pisado otra. (C5, C6, C7)
- [x] 1.3 `DrumJudge`, recorrido: bucle (incluida la nota pegada al final), salto atrás y adelante, pausa antes de la línea, `since`, notas nuevas y descarte de pendientes al desconectar. (C10, C11)
- [x] 1.4 `DrumJudge`, adelantos: un golpe que casa con una nota anunciada sale en `early` al momento; al publicarse cuenta como acierto una sola vez; si no se publica, no cuenta. (C9, C10)
- [x] 1.5 `Transport::lookAhead` y `SongPlayer`: tramos de los 150 ms reales siguientes dentro de una vuelta, tras la cuenta atrás, al dar la vuelta al bucle y al acabar; a otra velocidad; parado no da nada; el feed de guitarra no cambia. Los casos de `desktop/protocol/transport-cases.json` siguen pasando. (C9)
- [x] 1.6 `NoteChecker` y `AudioClock::heardAt`: golpes encolados desde otro hilo, juicio de batería o de guitarra según lo pedido, fallos decididos con el reloj sin audio de entrada, resultados con su `target`; no reserva memoria al encolar. La guitarra sigue igual. (C4, C9, C12)
- [x] 1.7 `AudioEngine`, trozos para la batería: con la guitarra apagada, el comprobador que los pide recibe canción y adelantos y no recibe entrada; sin pedirlos, nada cambia. (C4, C12)
- [x] 1.8 `AudioEngine`, sonido de los pads: apagado o sin pieza no suena; encendido suena con la canción parada, desde el primer bloque de 64 tras el golpe; cada pad usa el número de su pieza; 120 suena más que 40; 20 golpes a 30 ms dan 20 ataques; sin reservar memoria en el callback. (C14, C15, C17, C18)
- [x] 1.9 Volúmenes y banco real: «Mi instrumento» y principal al 50 % y al 0 % con rampa; con `default.sf3`, los golpes 42 y 44 cortan el 46, los diez sonidos se distinguen de silencio y todos acaban apagándose sin `noteOff` (si no, añadirlo). (C14, C16, C19)

## 2. Aparato MIDI, ajustes, puente y protocolo

Archivos: `desktop/src/Hardware.h`, `JuceMidiDevices.{h,cpp}`, `DrumInput.{h,cpp}`, `DrumSession.{h,cpp}` (nuevos), `SettingsStore.{h,cpp}`, `SoundProtocol.{h,cpp}`, `SoundController.{h,cpp}`, `Bridge.cpp`, `Main.cpp`, `desktop/CMakeLists.txt`, `desktop/protocol/{sound-commands,sound-state,note-marks,drum-hit}.json`; tests `DrumInputTests.cpp`, `DrumSessionTests.cpp` (nuevos), `FakeHardware.h`, `SettingsStoreTests.cpp`, `SoundProtocolTests.cpp`, `SoundControllerTests.cpp` o `SoundDrumsTests.cpp` (nuevo).

- [x] 2.1 `DrumInput`: la asignación inicial completa (22, 26, 35–59 y los sin pieza), cambios y vuelta a la inicial, reparto a sonido, puntuación y panel con la hora del motor, cola llena sin bloquear ni reservar. (C3, C4, C7)
- [x] 2.2 `SettingsStore`: guarda y lee la batería y los pads cambiados; valores que faltan o no se entienden toman los de la primera vez. (C1)
- [x] 2.3 `DrumSession` y `JuceMidiDevices`: lista lo conectado, abre la elegida y ninguna por su cuenta, la recupera al reabrir y al reconectar (por identificador o nombre único), aviso solo al desaparecer en uso, aviso si no se abre; ignora «note off» y fuerza 0. (C1, C11, C12)
- [x] 2.4 Protocolo: órdenes, estado, `drumHit` y `noteMarks.early` según los ejemplos de `desktop/protocol`, y mensajes mal formados rechazados. (C2, C3)
- [x] 2.5 `SoundController`: elegir, encender el sonido (apagado al arrancar), `drumHit` con la pieza o ninguna, asignar, cancelar y restablecer, `setCheckedDrums`, reenvío de resultados solo con batería conectada; `loadSong` vacía las notas; conectar `Bridge` y `Main` (el MIDI se destruye antes que el motor y el comprobador). La app compila en Mac. (C1, C2, C3, C11, C14)

## 3. Interfaz

Archivos: `ui/src/sound-bridge.ts`, `sound-panel.ts`, `sound.ts`, `drum-controls.ts` (nuevo), `sound-notices.ts`, `drums.ts`, `score-reader.ts`, `note-reader.ts`, `timeline.ts`, `marks.ts`, `playback-panel.ts`, `screen.ts`, `drum-scene.ts`, `drum-stage.ts`, `highway.ts`, `legend.ts`, `style.css`; tests `sound-bridge`, `screen-sound-panel`, `screen-sound`, `screen-drums`, `screen-legend`, `marks`, `drum-scene`, `drums` y `score-reader` en `ui/tests/`.

- [x] 3.1 Puente y panel: lista «Batería» (conectada, no conectada, ninguna elegida), último golpe con su pieza o sin ella, asignar, cancelar (también al cerrar el panel), volver a la inicial y avisos en las dos pantallas. (C1, C2, C3, C11)
- [x] 3.2 «Escuchar mi batería» en el panel y en el juego, apagado al abrir, visible solo con batería conectada; sin ella, la pantalla de guitarra y el navegador quedan como antes. (C12, C14)
- [x] 3.3 Partitura: los golpes de adorno quedan marcados y se siguen dibujando; a comprobar van un elemento por golpe, sin adornos ni sonidos que no se dibujan. (C8)
- [x] 3.4 `marks.ts` y `playback-panel.ts`: `setCheckedDrums` con `target` y `since` en los mismos casos que la guitarra (volver al principio, canción acabada, cambio de pista y de canción), porcentajes con batería conectada y conservados al desconectar, `early` destella sin contar y el acierto posterior cuenta sin repetir el destello; la guitarra, sin cambios. (C6, C8, C10, C11, C12)
- [x] 3.5 Destello en la autopista de batería: del color de la pieza en su carril, barra para el bombo, nada al fallar, en el primer fotograma tras el resultado. (C9)
- [x] 3.6 Leyenda de batería con la entrada del destello en la app y sin ella en el navegador. (C13)

## 4. Integración y pruebas

- [x] 4.1 Con la app compilada en Mac y el controlador IAC (o un programa que mande notas MIDI): elegir, asignar, reabrir, desconectar y reconectar; medir que del golpe al destello pasan menos de 0,1 s (registrando ambas horas) y que no hay cortes ni bajan las 59 imágenes por segundo. Ejecutar todos los tests, el linter, la compilación y `npx -y @fission-ai/openspec@2.4.2 validate bateria-midi --strict`. Si no hay forma de enviar MIDI, anotarlo en el pull request. (C1, C9, C11)
  Hecho por partes: `JuceMidiDevices` con una batería virtual de CoreMIDI, y la página en Chrome con un puente simulado. No se ha manejado la app entera a mano ni se han medido las imágenes por segundo.
- [ ] 4.2 **David:** con su batería, cada pad va a su pieza (incluidos aros, charles abierto, cerrado y pisado). (C20)
- [ ] 4.3 **David:** tocando una canción, los destellos y los porcentajes cuadran con lo tocado. (C21)
- [ ] 4.4 **David:** con auriculares en la salida de la app y el módulo bajado, no se nota retardo entre golpe y sonido. (C22)
