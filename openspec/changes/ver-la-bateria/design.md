# Design

## Context

`score-reader.ts` y `note-reader.ts` son los únicos que usan alphaTab, y hoy dejan sin notas las pistas de batería. `timeline.ts` y `scene.ts` son lógica pura; `highway.ts` solo pinta. `playback-panel.ts` oculta el minimapa y pone un aviso si la pista es de batería. Motivación y alcance: ver `proposal.md`.

Comprobado en alphaTab 1.10, en los cinco formatos: `track.percussionArticulations[note.percussionArticulation]` da `id`, `elementType` y `outputMidiNumber`. Las pistas de percusión que alphaTab no reconoce, como la de `congas.gp`, no traen articulación: el sonido es el número MIDI de `note.fret`.

## Goals / Non-Goals

**Goals:**

- Que lo que se dibuja se decida en módulos puros, que se prueban sin WebGL.
- Que la batería use los mismos tiempos que las notas, sin otra cuenta de repeticiones y tempos.

**Non-Goals:**

- Preparar la entrada MIDI o la puntuación.

## Decisions

### Clasificación de los sonidos

Se hace por el número MIDI de salida (General MIDI), que es igual en los cinco formatos. Alternativa: por nombre, que falta en las pistas sin articulación.

| Pieza | MIDI |
| --- | --- |
| Bombo | 35, 36 |
| Caja | 37, 38, 40 |
| Charles | 42 cerrado, 46 abierto, 44 pisado |
| Tom agudo | 50, 48 |
| Tom medio | 47, 45 |
| Tom de suelo | 43, 41 |
| Crash | 49, 57, 52 (china), 55 (splash) |
| Ride | 51, 53, 59 |

El charles entreabierto suena con el 46, así que se dibuja abierto.

Excepción: algunos sonidos usan un MIDI de la batería sin ser de ella. Los de `elementType` Grancassa, Piatti, Bell Tree, Jingle Bell, Tinkle Bell y Metronome cuentan como sonidos que faltan.

### Nombres de los sonidos que faltan

Salen de una tabla en español por número MIDI, por ejemplo 56 «cencerro», 63 «conga aguda» y 64 «conga grave». Los que comparten número con otro sonido, como los de la excepción o Golpe, que usa el 62 de la conga, se nombran por su `elementType`. Un número que no esté en la tabla se muestra como «sonido MIDI 27».

### Datos

`Track` gana dos campos, vacíos si la pista no es de batería:

- `hits`: compás escrito, posición en negras, pieza y, en el charles, cómo se toca.
- `missingSounds`: nombres sin repetir, en el orden en que aparecen en la partitura.

Se leen con lo que ya hay en `note-reader.ts`: los compases con %, el swing y las ligadas, que no dan un golpe nuevo. Dos golpes iguales en la misma pieza y en el mismo instante son uno.

### Línea de tiempo

`timeline.ts` da los eventos de batería con el mismo cálculo que los de las notas. Si la canción empieza con un golpe de adorno, cuenta como una nota de adorno: el primer compás espera a que suene, en todas las pistas.

### Escena

`drum-scene.ts`, puro, tiene los carriles, los colores, la forma de cada golpe, los que están a la vista y los carriles en uso. Comparte con `scene.ts` los 3 segundos a la vista y los 1,5 de antelación. Alternativa: meter la batería en `scene.ts`, que trata de cuerdas, trastes y mano, y no comparte nada más.

### Dibujo

`Highway.draw` recibe una vista que es de cuerdas o de batería, y oculta los objetos de la otra. Lo propio de la batería está en `drum-stage.ts`. Se usa el mismo lienzo y contexto WebGL: los navegadores solo permiten unos pocos, y así cambiar de pista no crea otro.

### Panel

- El minimapa recibe los eventos de la pista, sean notas o golpes; solo usa su inicio.
- El aviso de sonidos que faltan es un elemento propio, junto a la autopista. El que ya existe ocupa su lugar y queda solo para el navegador sin 3D.

### Supuestos menores

- La altura de los bloques del minimapa cuenta solo los golpes que se dibujan.
- El bombo tiene un color propio, distinto de los siete, y no enciende ningún carril.
- Los golpes no llevan estela ni marco de grupo, y desaparecen al pasar la línea.
- Dos platos distintos del carril del crash en el mismo instante se ven como un golpe.
- Si el charles se toca de dos formas en el mismo instante, se ve una: la del pie antes que el abierto, y el abierto antes que el cerrado.
- Una ligada sin nota de origen no suena, así que no da un golpe ni un aviso.
- En las pistas de percusión que alphaTab no reconoce no hay `elementType`: la excepción de los otros instrumentos no se puede aplicar.
- Un plato que se apaga con la mano se dibuja como un golpe normal, y el plato invertido («Reverse Cymbal»), como un crash, porque usa su número MIDI.
- Sin 3D, con la batería se ve el mismo aviso que con la guitarra y no el de los sonidos que faltan.

## Risks / Trade-offs

- [Un archivo con sonidos personalizados puede llevar otro número MIDI de salida] → Va al carril de ese número o al aviso; no se pierde sin decirlo.
- [Los nombres y colores de los carriles pueden leerse mal en ventanas estrechas] → jsdom no lo comprueba; David lo mira en la tarea 6.1.
- [El propósito de la spec `autopista-notas` solo habla de guitarra y bajo, y OpenSpec no lo cambia al archivar] → Se corrige a mano al archivar; está anotado al final de `tasks.md`.
