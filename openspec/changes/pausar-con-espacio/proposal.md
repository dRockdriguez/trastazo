## Why

Issue: https://github.com/dRockdriguez/trastazo/issues/56

Con el instrumento en las manos, pausar y reanudar obliga a apuntar al botón con el ratón.

## What Changes

- En la pantalla de juego, la barra espaciadora hace lo mismo que el botón «Reproducir» / «Pausar».
- Funciona aunque se acabe de usar otro botón o control, que no se vuelve a accionar. Los botones se siguen pulsando con Intro.

Quedan fuera otros atajos, cambiar la tecla y usar espacio desde la ventana del plugin.

## Capabilities

### Modified Capabilities

- `reproduccion`: pausar y reanudar con la barra espaciadora.

## Impact

`ui/src/screen.ts`, `ui/src/playback-panel.ts`, sus tests y el README.
