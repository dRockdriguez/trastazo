## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/55

Al practicar un bucle, la cuenta atrás de cada vuelta corta el paso de una a otra.

## What Changes

- La cuenta atrás suena y se ve solo al pulsar «Reproducir». Las demás vueltas del trozo empiezan justo al acabar la anterior.
- El trozo deja de llevar cuenta propia en la orden que la interfaz manda al motor.

Queda fuera elegir si se quiere cuenta en cada vuelta y dejar un silencio entre vueltas.

## Capabilities

### Modified Capabilities

- `reproduccion`: cuándo se cuenta.
- `metronomo`: qué clics suenan al repetir un trozo.
- `sonido-cancion`: cuándo suena la primera nota de cada vuelta.

## Impact

`ui/src/player.ts`, `ui/src/sound-bridge.ts`, el transporte y el protocolo de `desktop/`, sus casos compartidos y el README.
