# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Entre paréntesis, los criterios de «Qué se comprueba» de la issue. Solo el grupo 5 exige que David pruebe con el instrumento.

Órdenes (desde la raíz):

- **C++:** `cmake -S desktop -B desktop/build -DCMAKE_BUILD_TYPE=Debug && cmake --build desktop/build --target TrastazoTests --parallel && ctest --test-dir desktop/build --output-on-failure`
- **UI(x):** `cd ui && npx vitest run tests/x`

## 1. Motor

- [ ] 1.1 `NoteJudge`: al dar la vuelta a un trozo, una nota a 0,05 s del final se decide (acierto y fallo, guitarra y acorde) y la primera de la vuelta siguiente no comparte ataque; al saltar atrás, las ya alcanzadas se deciden; una justo en el final del trozo no cuenta. Sustituye los tests que esperaban descartarlas (criterios 11 y 12). Prueba: C++.
- [ ] 1.2 `NoteJudge` con `since`: descarta las pendientes y los trozos anteriores; con las mismas cuerdas, la primera nota tras empezar de cero se juzga (criterio 10). Prueba: C++.
- [ ] 1.3 `since` en `setCheckedNotes`: `SoundProtocol`, `SoundController`, `NoteChecker` y `desktop/protocol/checked-notes.json` (criterio 10). Prueba: C++.

## 2. Cuenta en la página

- [ ] 2.1 `marks.ts`: cuenta cada resultado del `target` actual, también el de la vuelta anterior; porcentajes y redondeo (8/2, 999/1, sin notas, bucle 5+10 de 20); un acorde suma uno; guitarra apagada oculta sin borrar (criterios 6, 7, 8, 12 y 13). Prueba: UI(marks.test.ts).
- [ ] 2.2 `since` en `sound-bridge.ts` y cuándo se pone a cero en `playback-panel.ts`: volver al principio, canción acabada, pista nueva y otra canción sí; pausar, seguir, velocidad, saltos y repetir pista no (criterios 9, 10 y 11). Prueba: UI(sound-bridge.test.ts) y UI(screen-sound.test.ts).
- [ ] 2.3 Porcentajes junto al compás: guion, valores, siguen al pausar y acabar; nada en batería, navegador ni con la guitarra apagada (criterios 6, 8 y 13). Prueba: UI(screen-sound.test.ts).

## 3. Destello y leyenda

- [ ] 3.1 Destellos en la vista: solo al acertar; uno por cada nota del instante, con su cuerda, traste, color y si va al aire; dura 0,4 s de reloj de página; nada con la guitarra apagada, en batería ni en el navegador; se borran al empezar de cero. Quita `visibleMarks`, `uncovered` y `mark-overlap.test.ts` (criterios 1, 3, 4, 5 y 13). Prueba: UI(marks.test.ts) y UI(screen-sound.test.ts).
- [ ] 3.2 Leyenda: entrada del brillo solo en la app de escritorio, sin ✓ ni ✗ (criterio 5). Prueba: UI(screen-legend.test.ts).
- [ ] 3.3 Dibujo del destello en `highway.ts` y su estilo. Aspecto, sin test previo: comprobar en el navegador con resultados de prueba los siete colores, notas al aire y acordes, comparando con una nota en la línea sin destello (criterios 2 y 3).

## 4. Comprobación final

- [ ] 4.1 Corregir el `Purpose` de `openspec/specs/reconocimiento-notas/spec.md` para que diga destello y porcentajes en vez de marcas.
- [ ] 4.2 Todo en verde: la orden C++, `cd ui && npm test && npm run lint && npm run build` y `npx -y @fission-ai/openspec@2.4.2 validate sistema-puntuaciones --strict`. Confirmar que los tests de plazos del juez siguen pasando (criterio 4). Revisión con `revisor`, `revisor-audio` y `evaluador-deteccion`.
- [ ] 4.3 Generar la app con `scripts/build-mac.command` para la prueba de David (o lanzar el workflow si se toca algo propio de una plataforma).

## 5. Prueba de David

- [ ] 5.1 **David, con el instrumento:** tocando una canción, el destello se ve bien sin distraer y los porcentajes cuadran con lo tocado (criterio 14; de paso, criterios 2 y 4).
