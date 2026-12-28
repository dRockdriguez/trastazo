# trastazo

Aplicación de escritorio tipo Rocksmith para guitarra, bajo y batería. Lee partituras de Guitar Pro, deja practicar en bucle y puntúa lo que se toca. Se escribe en español: documentos, specs, commits y textos de la app.

Diseño técnico: https://claude.ai/artifact/G8XXGVp2p814TREX72LeEL

## Decisiones tomadas

- App propia desde cero. feedBack es solo referencia de producto: no se copia su código (AGPL).
- Motor de audio en C++ con JUCE e interfaz en TypeScript.
- El detector analiza la señal limpia y comprueba las notas que pide la partitura; no transcribe.
- El reloj es la posición del audio. Se puntúa el instante del ataque, no el momento en que se reconoce la nota.
- Mac primero es una suposición, pendiente de que David la confirme.

## Cómo se trabaja

1. **Lo que depende del audio o de tocar** empieza con un prototipo desechable (skill `prototipo`), sin spec ni subagentes.
2. **Lo demás**, y lo aprendido en los prototipos, pasa por OpenSpec:
   1. `creador-specs` redacta el cambio.
   2. David aprueba la spec. Sin su visto bueno no se programa.
   3. `tester` escribe los tests.
   4. `implementador` hace una tarea cada vez.
   5. `revisor` revisa el diff; además `revisor-audio` si toca el motor de audio, y `evaluador-deteccion` si toca la detección.
   6. Si afecta al audio o al juego, David lo prueba con el instrumento antes de archivar el cambio.

La sesión principal coordina y es la única que habla con David.

## Ramas y pull requests

- Nada se escribe directamente en `main`. Cada cambio va en su rama, `feature/nombre-corto`, creada desde `main` al día.
- Cada rama se cierra con un pull request que cuenta qué cambia y qué se ha comprobado. Un pull request, un tema.
- La sesión principal lo fusiona sin pedir permiso a David cuando los tests pasan, la revisión que toque está resuelta y no hay conflictos. Fusión con squash, y después se borra la rama.
- Fusionar no sustituye a las aprobaciones de arriba: David sigue aprobando las specs y probando con el instrumento.
- Los subagentes no crean ramas ni pull requests, ni fusionan: lo hace la sesión principal.

OpenSpec necesita Node 22.20 o posterior: `npm install -g @fission-ai/openspec@2.4.2`.

## Reglas

- El repositorio es público. No subas grabaciones, partituras con derechos ni datos personales.
- Nada de `prototipos/` se importa desde la app.
