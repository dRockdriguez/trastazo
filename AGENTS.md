# trastazo

Aplicación de escritorio tipo Rocksmith para guitarra, bajo y batería. Lee partituras de Guitar Pro, deja practicar en bucle y puntúa lo que se toca.

Diseño técnico: https://claude.ai/artifact/G8XXGVp2p814TREX72LeEL

## Idioma

- **Código, en inglés:** nombres de carpetas y archivos de código, variables, funciones, tipos, clases de CSS y scripts.
- **Todo lo demás, en español:** textos de la app, documentos, OpenSpec, issues, commits, pull requests, comentarios del código y descripciones de los tests, que repiten las de la spec.

`prototipos/` conserva sus nombres: es código desechable.

## Decisiones tomadas

- App propia desde cero. feedBack es solo referencia de producto: no se copia su código (AGPL).
- Motor de audio en C++ con JUCE e interfaz en TypeScript.
- La interfaz se muestra en la ventana web de JUCE, sin Electron. Medido en `prototipos/003-autopista-mac`.
- El detector analiza la señal limpia y comprueba las notas que pide la partitura; no transcribe.
- El reloj es la posición del audio. Se puntúa el instante del ataque, no el momento en que se reconoce la nota.
- La app es para Mac y para Windows. La versión de Windows que se publica va sin ASIO: repartirla con ASIO exige un acuerdo con Steinberg o que el código sea GPL. La que lleva ASIO es solo para David y sale cifrada.

## Cómo se trabaja

La sesión principal coordina y es la única que habla con David. Antes de empezar, decide la vía y se la dice a David en una línea. Si duda entre las dos últimas, usa la spec.

| Vía | Cuándo | Cómo |
| --- | --- | --- |
| **Prototipo** | Hay que medir algo del audio o de la sensación al tocar antes de poder decidir | Skill `prototipo`: código desechable, sin spec |
| **Cambio pequeño** | Corregir un error, retocar textos o aspecto, ordenar código, configuración o documentación | TDD en la sesión principal, sin spec. Si toca código, lo revisa `revisor` |
| **Cambio grande** | Función nueva, cambio en cómo se detecta, se puntúa o se sincroniza, cambio en los datos que se guardan, o varias partes de la app a la vez | Spec aceptada, issue en GitHub y, cuando David lo pida, plan y TDD |

Si un cambio pequeño crece hasta cumplir algo de la última fila, se para y se prepara la spec. Si cambia algo que ya describe una spec, se corrige esa spec en el mismo pull request.

### Cambio grande

1. **Preparar la spec con David, en la conversación.** La sesión principal propone un borrador en lenguaje llano: qué hace, qué casos se comprueban y qué queda fuera. Se corrige hasta que David la acepta de forma expresa.
2. **Crear la issue en GitHub** con la spec aceptada, tal cual, con una casilla en cada criterio y con la etiqueta `pendiente`, y pasarle el enlace a David. La issue guarda lo acordado. Aquí se para: no se escribe código ni se toca el repositorio.
3. **Esperar a que David pida implementar esa issue.** Puede haber varias aceptadas a la vez; el orden lo elige David. Cuando lo pida, los pasos siguientes se hacen con la skill `implementar-issue`.
4. **Planificarla.** `creador-specs` pasa la issue a OpenSpec (spec, diseño y tareas) sin añadir decisiones. Es el plan de trabajo: David no lo revisa y no se le pide el visto bueno.
5. **Implementarla con TDD**, en la misma rama que el plan. El pull request la enlaza con `Implementa #número`, que no la cierra al fusionar.
6. **Revisarla.** `revisor` siempre; además `revisor-audio` si toca el motor de audio y `evaluador-deteccion` si toca la detección.
7. **Fusionarla** y decirle a David cómo probarla: en el navegador o, si afecta al audio o al juego, con el instrumento.
8. **Cerrar y archivar.** Cuando todas las casillas están marcadas, GitHub cierra la issue (`.github/workflows/close-tested-issues.yml`) y Claude archiva el cambio de OpenSpec sin que David lo pida: en cuanto lo diga en la conversación o, si ha marcado las casillas en GitHub, al empezar la siguiente issue. Si pide retoques de algo ya marcado, se desmarca su casilla y la issue se reabre con `por probar` hasta que los pruebe.

### Estado de las issues

| Momento | Estado |
| --- | --- |
| Spec aceptada | Abierta, con la etiqueta `pendiente` |
| Se empieza a planificar | Abierta, con `en progreso` en lugar de `pendiente` |
| Se para a preguntar a David | Sigue `en progreso`, con un comentario que dice qué falta |
| Se fusiona el pull request | Abierta, con `por probar` en lugar de `en progreso` |
| Fusionada y con todas las casillas marcadas | GitHub la cierra y le quita `por probar` |

Solo hay una issue `en progreso` por hilo de trabajo.

### Criterios de aceptación

La lista «Qué se comprueba» de cada issue son sus criterios de aceptación. Cada uno lleva una casilla:

```
## Qué se comprueba

1. [ ] Al pausar, no se queda ninguna nota sonando.
2. [ ] **David:** tocando con ToneGrid, no se nota retardo.
```

- **`David:`** va solo en lo que nadie más puede comprobar: con el instrumento, de oído o en su ordenador. Si una parte se puede comprobar sin él, se separa en otro criterio. Se decide al preparar la spec.
- **Las demás las marca la sesión principal** después de comprobarlas y de que `revisor` las repase. El pull request dice cómo se ha comprobado cada una.
- **Las de David** las marca él, o la sesión principal cuando él diga que esa prueba ha ido bien. Nunca por suposición.
- GitHub no deja fusionar si falta alguna casilla que no sea de David. Si se marca después de que falle, se repite el trabajo fallido.
- Si algo no se puede cumplir, no se marca ni se cambia el criterio: se pregunta a David.

### Cuándo preguntar a David

Desde que pide implementar una issue, se trabaja sin pedirle revisión ni confirmación. Solo se para y se le pregunta si:

- lo que hay que construir se aparta mucho de la issue, o el código obliga a cambiar el plan en algo que David notaría;
- falta una decisión de producto que la issue no resuelve y que costaría deshacer.

Las dudas menores las resuelve la sesión principal, y las cuenta en el pull request.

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
- En cada pull request, GitHub ejecuta el linter, los tests, la compilación con tipos, la validación de OpenSpec y los criterios de aceptación de la issue (`.github/workflows/checks.yml`). No se fusiona si algo falla, si aún no ha terminado o si la rama no está al día con `main`. Las reglas de `main` en GitHub no se quitan ni se rodean para fusionar.
- «App para Mac» (`app-mac.yml`) no se ejecuta en los pull requests. Si uno toca algo propio de Mac (`*_mac.mm`, el empaquetado o ese workflow), se lanza a mano en su rama y se espera a que pase antes de fusionar. Lo mismo con «App para Windows» (`app-windows.yml`) si toca algo propio de Windows (`*_windows.cpp`, `desktop/installer/` o ese workflow).
- Una comprobación nueva se añade a ese workflow y al `needs` de `all-checks`, que resume todas y es la que exigen las reglas de `main`.
- La sesión principal lo fusiona sin pedir permiso a David cuando esas comprobaciones pasan, la revisión que toque está resuelta y no hay conflictos. Fusión con squash, y después se borra la rama.
- Fusionar no sustituye a las aprobaciones de arriba: David sigue aceptando las specs y decidiendo qué issue se implementa.
- Los subagentes no crean ramas ni pull requests, ni fusionan: lo hace la sesión principal.

OpenSpec necesita Node 22.20 o posterior: `npm install -g @fission-ai/openspec@2.4.2`.

## Reglas

- El repositorio es público. No subas grabaciones, partituras con derechos ni datos personales, tampoco en las issues.
- Nada de `prototipos/` se importa desde la app.
