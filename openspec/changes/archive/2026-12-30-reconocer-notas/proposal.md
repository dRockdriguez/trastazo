# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/43

## Why

La app enseña las notas y deja tocar encima de la canción, pero no dice si se ha tocado bien. El prototipo 001 midió que, con la señal limpia, se puede comprobar si suenan las notas y los acordes que pide la partitura.

## What Changes

- En el juego, con una pista de guitarra o bajo y «Escuchar mi guitarra» encendido, la app comprueba cada nota de la partitura y, al pasar por la línea, la marca con ✓ o ✗.
- Acierto: suena la nota pedida (no otra ni su octava) y se ataca a menos de 150 ms de su momento, también a menos velocidad. Vale en cualquier cuerda y traste.
- Un acorde lleva una sola marca y se acierta si suena al menos el 70 % de sus notas.
- Cada ataque vale para una sola nota.
- Las notas muertas, los ligados y los slides no llevan marca.
- Al repetir un trozo, saltar o volver al principio se borran las marcas de lo que se va a tocar.
- La leyenda explica ✓ y ✗.

**Queda fuera:**

- Puntos, rachas, porcentajes y resumen final.
- Decir si se iba adelantado o atrasado, o qué nota se ha tocado en su lugar.
- Marcar notas de más que no están en la partitura.
- La batería: la app aún no recibe MIDI, y eso va en su propia spec.
- Un afinador y la calibración con cable. De momento se descuenta el retardo que declara la interfaz de audio.

## Capabilities

### New Capabilities

- `reconocimiento-notas`: comprobar lo que se toca contra la partitura y marcar cada nota como acertada o fallada.

### Modified Capabilities

Ninguna. La leyenda gana dos entradas, descritas en la capacidad nueva; las de `autopista-notas` no cambian.

## Impact

- `desktop/src`: detector portado del prototipo, juez de notas, un hilo de análisis, la entrada limpia que sale de `AudioEngine`, el recorrido de la canción que sale de `SongPlayer`, y dos mensajes nuevos.
- `desktop/CMakeLists.txt`: el módulo `juce_dsp` de JUCE (FFT) y una herramienta de medida que no se distribuye.
- `ui/src`: lectura de ligados, slides y altura de cada nota, envío de las notas a comprobar, marcas en la autopista y leyenda.
- Sin dependencias externas nuevas. No cambian los datos guardados. No se sube audio al repositorio.
