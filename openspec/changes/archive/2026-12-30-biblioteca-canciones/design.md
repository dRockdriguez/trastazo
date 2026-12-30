## Context

La interfaz (`ui/src`, TypeScript) corre en la ventana web de JUCE y habla con C++ (`desktop/src`) por eventos (`soundCommand`/`soundState`, `videoCommand`/`videoEvent`), con ejemplos de cada mensaje en `desktop/protocol/*.json` que comprueban los tests de los dos lados. Solo la interfaz sabe leer Guitar Pro (`parseScore`, alphaTab). `SettingsStore` guarda `settings.json` de forma atómica. El reproductor (`player.ts`) publica cada orden como un `Transport` con su hora de inicio en el reloj del motor. `screen.ts` alterna preparación y juego; `preparation.ts` abre el archivo con un `<input type="file">`.

## Goals / Non-Goals

**Goals:** los 13 criterios de la issue 44, con la lógica comprobable en Vitest y en `TrastazoTests`.

**Non-Goals:** lo que la issue deja fuera. Tampoco exportar ni importar la biblioteca.

## Decisions

### Dónde viven los datos
Carpeta `library/` junto a `settings.json`:

| Sistema | Ruta |
| --- | --- |
| Mac | `~/Library/Application Support/trastazo/library/` |
| Windows | `%APPDATA%\trastazo\library\` |
| Linux (solo tests y CI) | `~/.config/trastazo/library/` |

- `library.json`: `version`, `folders: [{id, name}]`, `songs: [{id, fileName, extension, title, artist, instruments, size, sha256, folderId|null, timesPlayed, secondsPlayed, lastPlayedAt|null, lastTrack|null}]`.
- `songs/<id>.<ext>`: la copia. El nombre es el `id` (UUID), así que no importan acentos ni nombres repetidos.
- Se escribe como `SettingsStore` (archivo temporal y sustitución). Esa escritura atómica se saca a una función común junto a `JsonValues` y la usan los dos.
- Al añadir: primero la copia y después el índice; al quitar: primero el índice y después la copia. Así nunca queda una canción en la lista por un corte a medias.
- Si `library.json` existe y no se entiende, se renombra a `library.json.damaged` antes de escribir otro, para no perder los datos. La app arranca como vacía.
- El desinstalador de Windows solo borra `%LOCALAPPDATA%` (WebView2 y vídeo): la biblioteca se conserva, como los ajustes.

### Reparto entre interfaz y C++
C++ guarda (`LibraryStore`), atiende mensajes (`LibraryController`, con la ruta y la hora inyectadas para los tests) y traduce JSON (`LibraryProtocol`). La interfaz lee las partituras, pinta, busca, ordena y decide qué se ha practicado. `Main.cpp` crea el controlador y `Bridge` pasa los eventos `libraryCommand` / `libraryEvent`.

Órdenes: `requestLibrary`, `addSong {fileName, data, title, artist, instruments}`, `openSong {id}`, `removeSong {id}`, `createFolder {name}`, `renameFolder {id, name}`, `deleteFolder {id}`, `moveSongs {ids, folderId}`, `setSongTrack {id, track}`, `recordPractice {id, seconds, completed, flush}`.

Sucesos: `library {folders, songs}` (tras cada orden que cambia algo, salvo `recordPractice`), `addResult {fileName, result: added|duplicate|failed}`, `songContent {id, data}`, `songUnavailable {id}`, `writeFailed`.

`data` va en base64, como el vídeo. Los archivos de Guitar Pro pesan poco, así que no se trocean.

### Elegir archivos con `<input type="file" multiple>`
Frente a un diálogo de C++: ya funciona hoy en la app, JUCE admite selección múltiple en WKWebView y WebView2 la trae, se prueba en jsdom y la interfaz ya tiene los bytes para leer los datos. La app nunca conoce la ruta del original, así que no puede tocarlo.

### Identidad y daño: SHA-256
`juce_cryptography` (parte de JUCE, se añade a `target_link_libraries`). Dos archivos son el mismo si coinciden tamaño y SHA-256; se compara con el índice, sin leer las copias. Al abrir, se comprueba el SHA-256 de la copia: si falta o no coincide, `songUnavailable`. Si aun así la interfaz no puede leerla, muestra el mismo aviso. No se comprueba nada al listar (criterio 10). Volver a añadir el original de una copia dañada solo avisa de que ya está (la issue no pide reparar): para arreglarla se quita y se añade.

### Qué cuenta como tocado
Módulo puro `ui/src/practice.ts`: recibe cada `Transport` del reproductor y, al avanzar hasta `now()`, calcula por fórmula el tiempo en marcha y los tramos de canción recorridos. No depende de los fotogramas, que se paran con la ventana minimizada.

- Tiempo: segundos reales del reloj de la canción con la canción moviéndose; ni pausa ni cuenta atrás (en ella la canción está quieta, spec `reproduccion`).
- «Ha sonado al menos la mitad»: unión de los tramos recorridos, en segundos de partitura, ≥ 50 % de la duración. Así repetir un trozo no suma cobertura (criterio 5).
- «Empezar»: abrir la canción, una orden que la deje en el segundo 0 (volver al principio, saltar al compás 1) y reproducir tras terminar. Todo ello y llegar al final vacían la cobertura. La vuelta de un trozo no es una orden.
- Envío: la diferencia acumulada con `recordPractice` cada segundo (temporizador, no fotograma) y, con `flush`, al pausar, al terminar y al volver a la preparación. C++ escribe en disco con `flush`, cada 5 s si hay cambios y al cerrar. `lastPlayedAt` lo pone C++ cuando llegan segundos.

### Pantallas
- `Environment` gana `library` (puente y temporizador), `null` en navegador y en los tests de pantalla existentes: allí todo sigue igual.
- Con biblioteca, `screen.ts` tiene tres pantallas y `preparation.ts` cambia el selector de archivo por «Volver a la biblioteca». Elegir una canción, también la que ya estaba abierta, la abre de nuevo desde el principio.
- `ui/src/library.ts` (pantalla) y `library-list.ts` (buscar, ordenar, filtrar; funciones puras). Puente en `library-bridge.ts`.
- Carpetas: lista lateral «Todas», «Sin carpeta» y cada carpeta. Con texto en la búsqueda se mira en todas. Casillas y «Mover a» para varias.
- Confirmación de quitar con `<dialog>` propio, como el vídeo grabado. Borrar una carpeta no pide confirmación (no pierde datos).
- Nombres de carpeta: sin espacios sobrantes, no vacíos, sin repetir (sin distinguir mayúsculas ni tildes) ni «Sin carpeta»/«Todas». Si no vale, se dice y no cambia nada.
- Comparación sin tildes: `normalize('NFD')` quitando marcas; orden con `Intl.Collator('es')`.
- Tiempo como «45 s», «3 min», «1 h 5 min»; fecha corta del sistema en español.

### Probarlo de verdad
Comandos (los de `.github/workflows/checks.yml`):

```sh
cd ui && npm ci && npm run lint && npm test && npm run build
cd .. && cmake -S desktop -B desktop/build -G Ninja -DCMAKE_BUILD_TYPE=Debug && cmake --build desktop/build
ctest --test-dir desktop/build --output-on-failure
node --test scripts/*.test.mjs
npx --yes @fission-ai/openspec@2.4.2 validate --all --strict --no-interactive
```

En Mac, compilar la app (`-DCMAKE_BUILD_TYPE=Release`) y abrir `desktop/build/Trastazo_artefacts/Release/Trastazo.app`; sin Ninja se omite `-G Ninja`. `scripts/build-mac.command` actualiza el código antes de compilar, así que no sirve para una rama. Para las 500 canciones, `scripts/seed-library.mjs` escribe una biblioteca de prueba en una carpeta que se le indica y se niega si ya hay `library.json`. David prueba en Mac y Windows con los instaladores de «App para Mac» y «App para Windows».

## Risks / Trade-offs

- Cerrar de golpe puede perder hasta 5 s de tiempo tocado → aceptado.
- jsdom no mide como WKWebView → el límite de 1 s se comprueba además en la app con 500 canciones.
- 500 filas sin virtualizar → si no cumple, se optimiza antes de dar por hecha la tarea.
- El motor no sabe qué canción suena: la cuenta vive en la interfaz → se cubre con temporizador y `flush`.
- Coincidencias con otras ramas, sin depender de ellas: `feature/reconocer-notas` (PR 52) toca `screen.ts`, `playback-panel.ts`, `score-reader.ts`, `sound-bridge.ts`, `screen-helpers.ts`, `Bridge.cpp`, `Main.cpp` y `CMakeLists.txt`; `feature/cuenta-primera-vuelta` toca `player.ts`, `sound-bridge.ts`, `Transport` y `screen-practice.test.ts`, y cambia cuándo hay cuenta atrás. `practice.ts` lee la cuenta de cada `Transport`, así que vale con las dos reglas. La que se fusione después resuelve los conflictos al traer `main`.

## Open Questions

Ninguna.
