# app-escritorio Specification

## Purpose

Reúne todo Trastazo en una app para Mac que funciona sin conexión, recuerda la configuración y va fluida.

## Requirements

### Requirement: Una sola app para Mac
La app de escritorio SHALL incluir todo lo que hace la página de prueba, sin navegador, servidor ni conexión a internet. SHALL funcionar en Mac con Apple Silicon y con Intel.

#### Scenario: Sin conexión
- **GIVEN** un Mac sin conexión a internet
- **WHEN** el usuario abre la app, añade un archivo `.gp`, elige la canción y una pista y pulsa «Tocar»
- **THEN** ve la autopista y puede reproducir, repetir un trozo y cambiar la velocidad

#### Scenario: Los dos procesadores
- **WHEN** se genera la app
- **THEN** el mismo archivo contiene la versión de Apple Silicon y la de Intel

### Requirement: Recordar la configuración
La app SHALL recordar entre una vez y otra la entrada, la salida, el plugin con su sonido, los volúmenes principal, del metrónomo y del instrumento, la separación entre las notas, y si el panel de pistas quedó plegado. La guitarra SHALL empezar siempre apagada y el metrónomo, encendido. La partitura y los volúmenes de sus pistas no se recuerdan.

#### Scenario: Volver a abrirla
- **GIVEN** una interfaz elegida, un plugin con el sonido cambiado en su ventana, el instrumento al 80 %, el principal al 70 %, el metrónomo apagado y al 20 %, la separación al 180 %, el panel de pistas plegado y la guitarra encendida
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** la interfaz, el plugin con ese sonido, los tres volúmenes, la separación y el panel plegado están como los dejó
- **AND** la guitarra está apagada, el metrónomo está encendido y no hay ninguna partitura abierta

#### Scenario: Ajustes de la versión anterior
- **GIVEN** unos ajustes guardados sin volumen principal, ni del metrónomo, ni separación, con el instrumento al 80 %
- **WHEN** el usuario abre la app
- **THEN** el principal está al 100 %, el metrónomo, al 50 %, el instrumento, al 80 % y la separación, al 150 %

#### Scenario: Ajustes ilegibles
- **GIVEN** un archivo de ajustes dañado
- **WHEN** el usuario abre la app
- **THEN** la app se abre como la primera vez

#### Scenario: Separación guardada que no vale
- **GIVEN** unos ajustes con la separación al 90 %, al 250 % o con un texto en lugar de un número, y el instrumento al 80 %
- **WHEN** el usuario abre la app
- **THEN** la separación está al 100, al 200 o al 150 %, en ese orden
- **AND** el instrumento sigue al 80 %

### Requirement: Fluidez y sonido sin cortes
Al tocar durante 5 minutos con el plugin, la app SHALL mostrar la autopista a 59 imágenes por segundo o más, de media, y el sonido SHALL tener 0 cortes. Un corte es un bloque de audio que el sistema da por perdido o que tarda en calcularse más de lo que dura.

#### Scenario: Cinco minutos con ToneGrid
- **GIVEN** el Mac de David (M1 Pro), su interfaz M-Audio a 44100 Hz con bloques de 64 muestras, ToneGrid y la guitarra encendida
- **WHEN** toca con la autopista a la vista durante 300 segundos de canción
- **THEN** la media es de 59 imágenes por segundo o más
- **AND** hay 0 cortes de audio

#### Scenario: macOS no deja quitar el límite de imágenes
- **GIVEN** una versión de macOS que no permite quitar el límite de 60 imágenes por segundo de la ventana web
- **WHEN** el usuario abre la app y toca
- **THEN** la app funciona igual, con el ritmo que dé macOS
