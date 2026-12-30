# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Entre paréntesis, los criterios de «Qué se comprueba» de la issue. Solo el grupo 9 exige que David pruebe con el instrumento.

Órdenes (desde la raíz):

- **C++:** `cmake -S desktop -B desktop/build -DCMAKE_BUILD_TYPE=Debug && cmake --build desktop/build --target TrastazoTests --parallel && ctest --test-dir desktop/build --output-on-failure`
- **UI(x):** `cd ui && npx vitest run tests/x`

## 0. Preparar

- [x] 0.1 `brew install cmake` (no está en este Mac) y `cd ui && npm ci && npm run build`. Prueba: la orden C++ pasa antes de tocar nada.

## 1. Detector (`NoteDetector`, `NoteDetectorTests.cpp`; señales sintéticas)

- [x] 1.1 Ataques (criterio 1): el de una cuerda pulsada a ±15 ms; ninguno en silencio. Añade `juce_dsp` al CMake. Prueba: C++.
- [x] 1.2 Nota suelta (criterio 1): acepta 40, 52, 64 y 76 y rechaza semitonos vecinos y octavas; bajo 28 y 43; silencio. Prueba: C++.
- [x] 1.3 Acordes (criterio 1): notas presentes de un acorde; silencio; un acorde de otras notas. Prueba: C++.
- [x] 1.4 Afinaciones y frecuencias de muestreo (criterio 1): Re2 en Drop D, Do2 en Drop C, Si0 en bajo de 5, nota por encima de 88 sin fallar; 44,1, 48 y 96 kHz. Prueba: C++.

## 2. Medida con las tomas (criterio 4)

- [x] 2.1 `desktop/evaluation/takes.json` desde `tomas.py` y su lectura. Cubre: eventos, afinación y tempo de las ocho tomas. Prueba: C++.

## 3. Juez (`NoteJudge`, `NoteJudgeTests.cpp`; audio y horas simulados)

- [x] 3.1 Acierto y fallo (criterios 1 y 7): ±140 ms ✓; ±160 ms, otra nota, octava o nada ✗; al 50 % el margen son 150 ms reales. Prueba: C++.
- [x] 3.2 Un ataque, una nota (criterio 2): dos iguales a 150 ms y un ataque; roce 40 ms antes; dos ataques a 94 ms dan dos ✓. Prueba: C++.
- [x] 3.3 Acordes (criterio 1): una sola marca; 3 de 4 ✓ y 2 de 4 ✗. Prueba: C++.
- [x] 3.4 Recorrido (criterios 6 y 8): nota no alcanzada al pausar, sin marca; alcanzada, se decide; salto atrás y vuelta de trozo descartan pendientes; ataque temprano tras la cuenta atrás; sin notas o apagado, nada. Prueba: C++.
- [x] 3.5 Plazos (criterio 3): ✓ antes de `ataque + ventana + 20 ms` y ✗ antes de `momento + 0,33 s` en nota, bajo y acorde; anotar lo que tarda un análisis en Release. Prueba: C++.
- [x] 3.6 `TrastazoEvaluate` (criterio 4): alineación, aciertos, aceptaciones falsas y ruidos como `evaluar.py`, sobre `NoteJudge`. Test con una toma sintética escrita en un directorio temporal. Prueba: C++. Después, la medida real: `T=$(mktemp -d); for f in ~/Desktop/grabaciones/*.mp3; do afconvert -f WAVE -d LEI16 "$f" "$T/$(basename "${f%.mp3}").wav"; done; cmake -S desktop -B desktop/build-eval -DCMAKE_BUILD_TYPE=Release && cmake --build desktop/build-eval --target TrastazoEvaluate --parallel && desktop/build-eval/TrastazoEvaluate_artefacts/Release/TrastazoEvaluate "$T"`. Cumplido: ≥ 95 % notas, ≥ 85 % acordes, ≤ 5 / 10 / 5 % de notas, acordes y ruidos aceptados. No subir audio ni `build-eval/`.

## 4. Motor

- [x] 4.1 Trozos de `SongPlayer` y entrada limpia de `AudioEngine` con su hora (criterios 7 y 9): confirmar en JUCE qué incluyen las latencias; la entrada entregada es la misma con plugin, volumen 0 y canción sonando; el callback no reserva memoria ni espera (`MemoryCounter.h`). Prueba: C++.
- [x] 4.2 `NoteChecker` (criterios 3 y 9): cola e hilo de análisis; los resultados salen al momento; cola llena sin bloquear; cambiar de aparato y cerrar sin errores. Prueba: C++.

## 5. Protocolo

- [x] 5.1 `setCheckedNotes` y `noteMarks` en `SoundProtocol`, `SoundController` y `Bridge` (criterio 8), con ejemplos en `desktop/protocol/`: se ignora si está mal formado; `loadSong` lo vacía; nada con la guitarra apagada. Prueba: C++.
- [x] 5.2 Lo mismo en `sound-bridge.ts`. Prueba: UI(sound-bridge.test.ts).

## 6. Qué se comprueba

- [x] 6.1 `key` y `unpicked` en `note-reader.ts` y `timeline.ts` (criterios 1 y 5): muertas, hammer-on, pull-off, ligado de mano izquierda, slide ligado sin marca; slide con repique sí; afinación y cejilla. Prueba: UI(score-reader.test.ts) y UI(timeline.test.ts).
- [x] 6.2 Envío desde `playback-panel.ts` (criterios 5 y 8): grupos por instante; batería vacío; navegador nada; al cambiar de pista o archivo, `target` nuevo. Prueba: UI(screen-sound.test.ts).

## 7. Marcas

- [x] 7.1 `marks.ts` (criterio 6): borrar al retroceder, incluida la nota del punto; vuelta de trozo; resultado atrasado; otro `target`; guitarra apagada. Prueba: UI(marks.test.ts).
- [x] 7.2 La vista lleva las marcas (criterios 1, 5 y 8): una por acorde, al menos 0,5 s, nada en batería ni navegador. Prueba: UI(screen-sound.test.ts).
- [x] 7.3 Leyenda con ✓ y ✗ solo en la app de escritorio (criterios 8 y 10). Prueba: UI(screen-legend.test.ts).
- [x] 7.4 Dibujo de ✓ y ✗ en `highway.ts`, sobre la línea, sin verde ni rojo. Aspecto, sin test previo: se comprueba en el navegador dando marcas de prueba.

## 8. Comprobación final

- [x] 8.1 Todo en verde: la orden C++ y `cd ui && npm test && npm run lint && npm run build`; `npx -y @fission-ai/openspec@2.4.2 validate reconocer-notas --strict`. Repetir la medida de 3.6 y ponerla en el pull request, con el `revisor-audio` y el `evaluador-deteccion`.
- [x] 8.2 Si el cambio toca algo propio de Mac o Windows, lanzar su workflow; si no, generar la app con `scripts/build-mac.command` para las pruebas de David.

## 9. Pruebas de David

- [x] 9.1 **David, con el instrumento:** una canción con guitarra y otra con bajo; las marcas coinciden con lo tocado y salen sin retraso molesto (criterios 3 y 11).
- [x] 9.2 **David, con el instrumento:** 5 minutos con ToneGrid, 0 cortes y la autopista a 59 imágenes por segundo o más (criterio 12).
