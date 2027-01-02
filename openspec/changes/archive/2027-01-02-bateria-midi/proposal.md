# Tocar la batería por MIDI

Issue: https://github.com/dRockdriguez/trastazo/issues/79

## Why

La app ya enseña las pistas de batería, pero no sabe si se tocan: solo se puede practicar puntuando con guitarra o bajo. Con una batería electrónica conectada por MIDI, la app puede saber qué pad se golpea y cuándo, puntuarlo y hacerlo sonar.

## What Changes

- En el panel Sonido se elige la batería entre los aparatos MIDI conectados. La app la recuerda, con la asignación de sus pads.
- Los números MIDI habituales vienen asignados. Cada pad se puede asignar a otra pieza golpeándolo, y se puede volver a la asignación inicial.
- En el juego, con una pista de batería, cada golpe se compara con la partitura con el mismo margen que la guitarra (150 ms): destello del color de la pieza al acertar y porcentajes de correctas e incorrectas.
- Botón «Escuchar mi batería», apagado al abrir la app, que hace sonar cada pad con los sonidos de batería de la canción, con el volumen «Mi instrumento» y el principal.
- Aviso si la batería se desconecta; al volver a conectarla funciona sin elegirla otra vez.

Fuera de esta propuesta: rudimentos; puntuar la fuerza, los acentos, el aro, la campana o cuánto se abre el charles; plugins de batería; cortar un plato con la mano; contar los golpes de más y decir si se va adelantado o atrasado; baterías acústicas con micrófono.

## Capabilities

### New Capabilities

- `bateria-midi`: elegir una batería MIDI, asignar sus pads, puntuar lo que se toca y oírlo por la app.

### Modified Capabilities

- `reconocimiento-notas`: «Cuándo se comprueba» deja de decir que con una pista de batería nunca hay marcas.

## Impact

- **Motor (C++):** lectura MIDI, juez de batería, aviso anticipado de las notas que van a sonar y sonido de los pads mezclado en la salida.
- **Ajustes:** se guardan la batería elegida y los pads cambiados.
- **Puente y protocolo:** órdenes y estado nuevos, el evento `drumHit` y un campo nuevo en `noteMarks`.
- **Interfaz:** panel Sonido, controles del juego, autopista de batería, porcentajes y leyenda.
- **Dependencias:** ninguna nueva; el MIDI lo da JUCE (`juce_audio_devices`), igual en Mac y en Windows. En el navegador no cambia nada.
