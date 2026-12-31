## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/67

Para practicar hay que tener el instrumento afinado como lo pide la canción, y hoy hace falta un afinador aparte.

## What Changes

- Un botón «Afinar» en la preparación y en el juego de la app de escritorio. Al abrirlo en el juego, la canción se pausa.
- El afinador usa la afinación de la pista de guitarra o bajo elegida; sin ella, se elige guitarra o bajo estándar.
- Reconoce sola la cuerda que suena, o compara con la que el usuario fije, y dice si tensar o aflojar, con aguja y centésimas de semitono.
- Las cuerdas afinadas (a 3 centésimas o menos) quedan señaladas.
- Escucha la señal limpia; mientras está abierto, el instrumento no suena por la app.

Quedan fuera: elegir a mano otras afinaciones o crearlas, cambiar la referencia de La = 440 Hz, oír la nota de cada cuerda, afinar varias cuerdas de un rasgueo y afinar la batería.

## Capabilities

### New Capabilities

- `afinador`: afinar la guitarra o el bajo dentro de la app.

### Modified Capabilities

Ninguna.

## Impact

- C++ (`desktop/`): medida de la frecuencia, entrada limpia al afinador y silencio del instrumento en `AudioEngine`, una orden y un aviso nuevos en el puente.
- `ui/`: botón, diálogo del afinador, lógica de cuerdas y centésimas.
- Sin dependencias nuevas ni datos guardados.
