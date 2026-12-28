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

La sesión principal coordina y es la única que habla con David. Antes de empezar, decide la vía y se la dice a David en una línea. Si duda entre las dos últimas, usa la spec.

| Vía | Cuándo | Cómo |
| --- | --- | --- |
| **Prototipo** | Hay que medir algo del audio o de la sensación al tocar antes de poder decidir | Skill `prototipo`: código desechable, sin spec |
| **Cambio pequeño** | Corregir un error, retocar textos o aspecto, ordenar código, configuración o documentación | TDD en la sesión principal, sin spec. Si toca código, lo revisa `revisor` |
| **Cambio grande** | Función nueva, cambio en cómo se detecta, se puntúa o se sincroniza, cambio en los datos que se guardan, o varias partes de la app a la vez | Spec aceptada y después TDD |

Si un cambio pequeño crece hasta cumplir algo de la última fila, se para y se prepara la spec. Si cambia algo que ya describe una spec, se corrige esa spec en el mismo pull request.

### Cambio grande

1. **Preparar la spec con David, en la conversación.** La sesión principal propone un borrador en lenguaje llano: qué hace, qué casos se comprueban y qué queda fuera. Se corrige hasta que David la acepta de forma expresa. Hasta entonces no se escribe en el repositorio.
2. **Guardarla.** `creador-specs` la pasa a OpenSpec sin añadir decisiones. Se fusiona en un pull request propio, sin código.
3. **Implementarla con TDD**, en otra rama.
4. **Revisarla.** `revisor` siempre; además `revisor-audio` si toca el motor de audio y `evaluador-deteccion` si toca la detección.
5. **Probarla.** Si afecta al audio o al juego, David la prueba con el instrumento antes de fusionar.
6. **Archivar** el cambio de OpenSpec.

Si al implementar aparece algo que cambia lo acordado, se para y se habla con David.

### TDD

Un comportamiento cada vez, nunca todos los tests de golpe:

1. **Rojo:** un test que falla porque el comportamiento aún no existe.
2. **Verde:** el código mínimo para que pase.
3. **Limpiar:** ordenar el código con todos los tests pasando.

En un cambio grande, `tester` hace el rojo e `implementador` el verde y la limpieza. En uno pequeño lo hace todo la sesión principal. Corregir un error empieza por un test que lo reproduce.

No llevan test previo la documentación, la configuración ni los retoques de aspecto. Lo que solo se puede comprobar tocando lo prueba David.

## Ramas y pull requests

- Nada se escribe directamente en `main`. Cada cambio va en su rama, `feature/nombre-corto`, creada desde `main` al día.
- Cada rama se cierra con un pull request que cuenta qué cambia y qué se ha comprobado. Un pull request, un tema.
- La sesión principal lo fusiona sin pedir permiso a David cuando los tests pasan, la revisión que toque está resuelta y no hay conflictos. Fusión con squash, y después se borra la rama.
- Fusionar no sustituye a las aprobaciones de arriba: David sigue aceptando las specs y probando con el instrumento.
- Los subagentes no crean ramas ni pull requests, ni fusionan: lo hace la sesión principal.

OpenSpec necesita Node 22.20 o posterior: `npm install -g @fission-ai/openspec@2.4.2`.

## Reglas

- El repositorio es público. No subas grabaciones, partituras con derechos ni datos personales.
- Nada de `prototipos/` se importa desde la app.
