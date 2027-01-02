Issue: https://github.com/dRockdriguez/trastazo/issues/88

## Why

La biblioteca tiene los controles repartidos y enseña botones que casi nunca hacen falta. En Sonido, la batería va aparte, con su propia lista y su propio botón, aunque solo se toca un instrumento cada vez. Los bocetos de `docs/bocetos/` enseñan cómo debe quedar.

## What Changes

### Biblioteca

- El aviso de actualización pasa a una franja fina, centrada arriba del todo.
- «Canciones», buscar, ordenar, «Añadir canciones» y «Añadir carpeta» van en la misma fila.
- Las carpetas van en una sola columna, con «+ Nueva carpeta» al final y un menú «⋯» en la elegida, en lugar de los botones y campos de debajo.
- La barra para mover solo sale con canciones marcadas.
- La biblioteca vacía lleva el mensaje y los dos botones de añadir en el centro.

### Sonido

- «Entrada» reúne las entradas de audio y las MIDI. **BREAKING**: desaparece la lista «Batería» y se usa una entrada cada vez.
- Con una de audio salen el plugin y su ventana; con una MIDI, los pads.
- Un solo botón, «Escuchar mi instrumento», en el panel y en la cabecera del juego.
- Con batería, el nivel se mueve con los golpes, no se pide el micrófono y «Afinar» se desactiva.
- Los avisos solo hablan de la entrada elegida y dicen «tu instrumento».
- La entrada elegida se recuerda; quien tenía audio y batería conserva la de audio.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `biblioteca-canciones`: disposición, carpetas, mover, biblioteca vacía y franja de actualización.
- `sonido-instrumento`: una sola entrada, un solo botón, nivel, avisos y entrada recordada.
- `bateria-midi`: la batería se elige en «Entrada», cuándo está en uso, su botón y su desconexión.
- `reconocimiento-notas`: nombre del botón y entrada que hace falta para comprobar.
- `pantallas`: contenido del panel Sonido y nombre del botón.
- `afinador`: desactivado con una entrada MIDI; nombre del botón.

## Impact

- Interfaz: `ui/src/` (biblioteca, sonido, estilos), sus tests y `ui/scripts/check-visual.mjs`.
- App: `desktop/src/` (ajustes, sesiones de aparatos, controlador y protocolo de sonido), `desktop/protocol/` y sus tests.
- Ajustes guardados: se añade qué clase de entrada está en uso. Lo guardado antes se sigue leyendo.
- `README.md`.

## Qué queda fuera

- El aviso de actualización de la preparación, que sigue donde está.
- Las filas de canciones: conservan sus datos, su aspecto y el botón «Quitar».
- Arrastrar canciones a una carpeta.
- En la biblioteca, cambiar lo que se guarda, cómo se busca u ordena, o cómo se añaden canciones y carpetas.
- Usar dos entradas a la vez, o cambiar de entrada sola al elegir la pista.
- Tocar con teclados u otros instrumentos MIDI: las entradas MIDI se tratan como baterías.
- Cambiar cómo se detecta, se puntúa o suena cada instrumento.
