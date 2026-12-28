# Tasks

Cada tarea se hace con TDD, un comportamiento cada vez: test que falla, código mínimo y limpieza. Está terminada cuando pasan los tests de los comportamientos que nombra y todos los anteriores (`npm test`, `npm run lint` y `npm run typecheck` en `ui/`).

Ninguna tarea exige que David pruebe con el instrumento. La 6.1 exige que la pruebe en el navegador.

## 1. Lectura de golpes

- [x] 1.1 Golpes en `Track`: un ritmo de charles, caja y bombo con su compás y posición; todas las piezas de la tabla de `design.md`, con los seis toms y los otros platos; charles abierto, entreabierto, cerrado y pisado; dos golpes a la vez, y dos iguales que cuentan como uno; compases con %, swing y ligadas; guitarra y bajo sin golpes. Usa `drums.gp`, una partitura inventada que se añade a `generate.mjs`.
- [x] 1.2 Sonidos que faltan: nombres en español, sin repetir y en orden; los que usan un MIDI de la batería sin ser de ella; un número sin nombre; las pistas de `congas.gp` y `similar-instruments.gp`; ninguno en una batería normal.
- [x] 1.3 Los cinco formatos: el mismo ritmo, con todas las piezas, da los mismos golpes en `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`. Los archivos se crean con `generate_legacy.py`, `generate_variants.py` y `generate.mjs`.

## 2. Línea de tiempo

- [x] 2.1 Eventos de batería: 0,250 s entre corcheas a 120; segunda vuelta a los 9,333, 11,333, 13,333 y 16,000 s con el tempo a 90 desde el compás 3; un golpe de adorno al principio retrasa el primer compás en todas las pistas.

## 3. Escena

- [x] 3.1 `drum-scene.ts`: siete carriles en orden, con nombre y colores distintos; carril y forma de cada pieza, las tres del charles y el bombo como barra sin carril; golpes a la vista con 3 segundos de antelación, los simultáneos con el mismo tiempo; carriles en uso con 1,5 segundos, sin que el bombo encienda ninguno.

## 4. Panel

- [x] 4.1 Elegir la batería: se ve su autopista en lugar del aviso; la canción no se mueve al pasar de guitarra a batería y volver, en marcha y en pausa, y se usa la misma autopista; el minimapa se ve, con bloques más altos donde hay más golpes, y sirve para saltar y repetir un trozo; la velocidad y la cuenta atrás funcionan; el botón del orden de las cuerdas no aparece y al volver conserva lo elegido; sin 3D se ve el aviso que ya existe. Cambian los tests que esperaban el aviso antiguo y el minimapa oculto.
- [x] 4.2 Aviso de sonidos que faltan: se ve con la autopista a la vista y nombra cada sonido una vez; también en una pista solo de congas; desaparece al elegir una pista a la que no le falta nada y al abrir otro archivo.

## 5. Dibujo

- [x] 5.1 Autopista de batería en `drum-stage.ts` y `highway.ts`: carriles con nombre y brillo, bombo, platos, tambores y las tres formas del charles, con el fondo, las rayas y la línea de la guitarra. Es aspecto y no lleva test previo: se comprueba en el navegador con `demo.gp`, que pasa a tener una batería completa, cambiando varias veces entre guitarra y batería sin que quede nada de la otra vista ni haya errores en la consola. Se actualiza el `README.md`, que dice que no hay vista de batería.

- [x] 5.2 Leyenda de los símbolos, pedida por David al probar la vista: una para batería y otra para guitarra y bajo; se puede plegar y sigue plegada al cambiar de pista y de archivo; sin 3D no se ve.

## 6. Comprobación

- [ ] 6.1 **Comprobación de David, sin instrumento:** en el navegador, con un archivo suyo, confirma que reconoce cada pieza y las tres formas del charles, que los nombres se leen, que el bombo se ve junto a otros golpes y que puede saltar y repetir un trozo. El archivo no se sube al repositorio.

## Workflow follow-up

- Al archivar, corregir a mano el propósito de `openspec/specs/autopista-notas/spec.md` para que incluya la batería.
