Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan sus tests y todos los anteriores: en `ui/`, `npm test`, `npm run lint` y `npm run typecheck`; en `desktop/`, `ctest`. Lo que es solo aspecto se comprueba con `npm run build && node scripts/check-visual.mjs`.

C1 a C29 son los criterios de la issue. Solo la 3.2 (C16) y la 3.3 (C29) las hace David; la 3.3 es la única que pide el instrumento.

Los dos grupos comparten `ui/src/style.css`, `ui/src/screen.ts`, `ui/scripts/check-visual.mjs` y `README.md`, así que van uno detrás de otro, no en paralelo.

## 1. Biblioteca

Archivos: `ui/src/library.ts`, `library-folders.ts`, `style.css`, `update-notice.css`, `screen.ts`; `ui/tests/screen-library*.test.ts`, `screen-update.test.ts`, `fake-library.ts`; `ui/scripts/check-visual.mjs`. `update-notice.ts` y `desktop/` no cambian.

- [x] 1.1 La franja sale la primera de la biblioteca con versión nueva o con la app por mover, y no se ve sin nada que avisar; estilo fino y centrado, sin tocar el de la preparación. (C1, C2)
- [x] 1.2 Cabecera en una fila: «Canciones», buscar, ordenar, «Añadir canciones» y «Añadir carpeta». (C3)
- [x] 1.3 Biblioteca vacía: mensaje y los dos botones en el centro, sin buscar ni ordenar; al añadir la primera vuelven a la cabecera. (C12)
- [x] 1.4 Columna de carpetas con «+ Nueva carpeta» al final: abre el campo con el foco, Intro y «Crear» crean, Esc cierra, un nombre que no vale conserva lo escrito; plegar y desplegar sigue igual. (C4, C5, C8)
- [x] 1.5 Menú «⋯» solo en la carpeta elegida del usuario, con crear subcarpeta, renombrar y borrar; borrar con subcarpetas pide confirmación; se quitan los botones y campos de debajo. (C6, C7)
- [x] 1.6 Barra de mover: solo con marcadas a la vista, cuenta, «Mover» y «Cancelar» desmarcan; en su fila, sin tapar la lista. (C9, C10, C11)
- [x] 1.7 Teclado: todo se hace sin ratón y el foco no se pierde al repintar la lista ni al cerrar el menú o un campo. (C13)
- [x] 1.8 `check-visual.mjs` recorre la biblioteca llena, vacía, con franja, barra y menú a 1440×820 y 1000×700, sin nada cortado, tapado ni bajo de contraste; se ajusta el estilo hasta que pase. (C11, C14, C15)

## 2. Sonido

Archivos: `desktop/src/SettingsStore.*`, `DeviceSession.*`, `DrumSession.*`, `DrumInput.*`, `SoundController.*`, `SoundProtocol.*`; `desktop/protocol/sound-*.json`; `desktop/tests/` de sonido y `FakeHardware.h`; `ui/src/sound.ts`, `sound-bridge.ts`, `sound-panel.ts`, `sound-notices.ts`, `guitar-controls.ts`, `drum-controls.ts`, `playback-panel.ts`, `screen.ts`, `style.css`; `ui/tests/screen-*.test.ts` y `sound-bridge.test.ts`; `ui/scripts/check-visual.mjs` y `measure-video.mjs`; `README.md`.

- [x] 2.1 Ajustes: se guarda qué clase de entrada está en uso y se deduce de los de antes (audio y batería → audio; solo batería → MIDI), sin perder plugin ni pads. (C23, C27)
- [x] 2.2 Protocolo: `inputKind`, `listening` y `setListening`, con sus ejemplos, en la app y en `sound-bridge.ts`. (C17, C20)
- [x] 2.3 Una entrada cada vez: elegir una MIDI cierra la de audio y al revés, deja de escuchar, y al volver se conservan plugin y pads. (C18, C19)
- [x] 2.4 Con MIDI no se pide el permiso del micrófono y la salida se abre sola, también una ASIO. (C25)
- [x] 2.5 `setListening` enciende lo elegido; `canListen` exige entrada y salida; se apaga al cambiar de salida o desconectarse la entrada; «Mi instrumento» cambia el volumen de las dos clases. (C20, C22)
- [x] 2.6 Nivel con batería: sube con cada golpe según su fuerza, con el botón apagado o encendido, cae y vuelve a 0. (C21)
- [x] 2.7 La entrada elegida se recupera al abrir o al enchufarla, de las dos clases; si falta se avisa con su nombre, y si falla la salida con batería, «Volver a intentarlo» no cambia de entrada. (C23)
- [x] 2.8 Avisos solo de la entrada elegida y con «tu instrumento». (C24)
- [x] 2.9 Puntuación: con la entrada de la pista, guitarra, bajo y batería puntúan como antes; con otra, nada, y la canción sigue. (C26)
- [x] 2.10 Panel: «Entrada» con los grupos «Audio» y «MIDI», sin la lista «Batería», y plugin o pads según la elegida, en el orden del boceto. (C17, C19)
- [x] 2.11 Un solo «Escuchar mi instrumento» en el panel y en la cabecera del juego; se quita el de abajo. (C20)
- [x] 2.12 «Afinar» desactivado con una entrada MIDI, en la preparación y en el juego. (C25)
- [x] 2.13 `check-visual.mjs` mide el panel y la cabecera del juego con las dos clases de entrada a 1440×820 y 1000×700; se ajusta el estilo hasta que pase. (C28)
- [x] 2.14 `README.md`: la entrada única y «Escuchar mi instrumento». Documentación, sin test.

## 3. Comprobación final

- [x] 3.1 Pasan tests, linter, tipos, compilación, `ctest` y `openspec validate`; `revisor` y `revisor-audio`. Al archivar, el `## Purpose` de `sonido-instrumento` pasa a hablar del instrumento, no solo de la guitarra.
- [ ] 3.2 **David:** en la app, la biblioteca se ve ordenada y se maneja con comodidad. (C16)
- [ ] 3.3 **David:** con el instrumento, cambiar de la guitarra a la batería desde «Entrada»: cada una suena y puntúa bien. (C29)
