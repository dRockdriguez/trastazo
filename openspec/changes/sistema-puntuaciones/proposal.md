# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/54

## Why

La app marca cada nota con ✓ o ✗, pero no dice cómo ha ido el conjunto, y los símbolos tapan la autopista. Con un destello al acertar y dos porcentajes se ve de un vistazo.

## What Changes

- **BREAKING** (de la interfaz): desaparecen las marcas ✓ y ✗ y sus entradas de la leyenda.
- Al acertar, el cuadrado de la nota, sobre las cuerdas, da un destello del color de su cuerda. Al fallar no pasa nada. En un acorde brillan todos; una nota al aire brilla con su forma.
- La leyenda explica el brillo.
- Durante el juego se ven el % de correctas y el de incorrectas, sin decimales y sumando 100, o un guion antes de la primera nota comprobada.
- Cada paso de una nota por la línea cuenta una vez; en un bucle se acumulan las vueltas.
- La cuenta se pone a cero al volver al principio, al reproducir otra vez una canción acabada, al cambiar de pista o al abrir otra canción.
- Las notas pegadas al final de un trozo dejan de quedarse sin comprobar.

Qué es un acierto, el margen de 150 ms y el 70 % de los acordes no cambian.

**Queda fuera:**

- Guardar la puntuación y la puntuación máxima en la biblioteca.
- Puntos, rachas, notas o estrellas, y una pantalla de resumen final.
- Puntuar la batería: la app aún no recibe MIDI.
- Que los porcentajes salgan en el vídeo grabado. El destello sí sale.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `reconocimiento-notas`: el destello sustituye a las marcas; se añaden los porcentajes y cuándo se ponen a cero.

## Impact

- `desktop/src`: el juez deja de descartar al dar la vuelta las notas que ya han pasado; `setCheckedNotes` gana `since` para empezar de cero sin perder la primera nota.
- `desktop/protocol/checked-notes.json` y sus tests de los dos lados.
- `ui/src`: `marks.ts`, `scene.ts`, `highway.ts`, `playback-panel.ts`, `screen.ts`, `legend.ts`, `sound-bridge.ts` y estilos.
- Sin dependencias nuevas ni cambios en los datos guardados.
