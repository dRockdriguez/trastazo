# Proposal

Issue: https://github.com/dRockdriguez/trastazo/issues/27

## Why

La interfaz solo funciona en el navegador, donde no puede sonar la guitarra por un plugin. Los prototipos 002 y 003 han demostrado que una app propia puede hacerlo sin cortes y con la autopista fluida. La issue #26 (oír la canción) necesita esta app.

## What Changes

- **App de escritorio para Mac:** una sola app con todo lo que ya tiene la página, y la guitarra o el bajo del usuario sonando por un plugin VST3 o AudioUnit.
- **Dos pantallas**, también en el navegador:
  - **Preparación**, la primera: archivo de Guitar Pro, pista que se toca y, solo en la app, el apartado Sonido.
  - **Juego:** la autopista con sus controles, el panel de activar y desactivar pistas, que se pliega como la leyenda, y un botón para volver.
- **Botón «Tocar»:** solo funciona con una partitura y una pista elegida; si no, la app dice qué falta.
- **Sonido:** entrada, salida, plugin y su ventana, volumen de la guitarra, «Escuchar mi guitarra» y nivel de entrada. Los tres últimos se ven también en el juego.
- **Avisos:** posible acople, interfaz que falta o se desenchufa, plugin que falta o falla y permiso de macOS denegado.
- **Se recuerda** la interfaz, el plugin con su sonido, el volumen y si el panel quedó plegado. La guitarra empieza siempre apagada.
- **Cambia lo que ya había:** la pista y el archivo se eligen en la preparación, donde la canción está en pausa. Ya no se cambia de pista ni de archivo con la canción en marcha.

**Queda fuera:**

- Oír la canción, el metrónomo y el volumen principal (issue #26).
- Una biblioteca de canciones o una lista de las últimas abiertas.
- Puntuar, calibrar el retardo y la batería por MIDI.
- Varios plugins en cadena.
- Windows y el App Store.

## Capabilities

### New Capabilities

- `pantallas`: preparación y juego, qué hace falta para pasar de una a otra y qué se conserva.
- `sonido-instrumento`: entrada, salida, plugin, volumen, nivel y avisos del sonido de la guitarra o el bajo.
- `app-escritorio`: la app para Mac, lo que recuerda y su rendimiento al tocar.

### Modified Capabilities

- `seleccion-pistas`: los interruptores están en un panel plegable del juego.
- `reproduccion`: cambiar de pista y abrir otro archivo se hacen en pausa, desde la preparación.
- `autopista-notas`: la autopista, sus avisos y la leyenda aparecen al pasar al juego, no al elegir la pista.

## Impact

- `desktop/`, nueva: app con JUCE 9.0.7, C++20 y CMake, con sus tests.
- `ui/src`: `screen.ts`, `playback-panel.ts`, `main.ts` y `style.css`; módulos nuevos para el sonido. Los tests que abren una partitura pasan por las dos pantallas.
- `.github/workflows`: trabajo `desktop` en `checks.yml`, obligatorio, y un flujo nuevo que genera la app para Mac.
- `README.md`.
- No toca la detección. Nada se importa de `prototipos/`.
