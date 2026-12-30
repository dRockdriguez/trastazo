# Biblioteca de canciones

Issue: https://github.com/dRockdriguez/trastazo/issues/44

## Why

Hoy cada vez que se quiere tocar hay que buscar el archivo en el disco, y la app no guarda nada de lo que se ha practicado. Una biblioteca permite tener las canciones a mano, ordenadas, y ver cuánto se ha tocado cada una.

## What Changes

- En la app, la biblioteca pasa a ser la primera pantalla. Al elegir una canción se pasa a la preparación, y desde ella se puede volver.
- **Añadir canciones** (uno o varios archivos de Guitar Pro) sustituye a **Abrir partitura** en la app. La app guarda una copia de cada archivo.
- De cada canción se ve el título, el artista, los instrumentos que se pueden tocar, las veces tocada, el tiempo tocado y la última vez.
- Carpetas de un solo nivel, mover varias canciones a la vez, buscar por título o artista y ordenar.
- La app recuerda la última pista elegida en cada canción.

Queda fuera: la puntuación máxima (la añadirá la spec de puntuación); carpetas dentro de carpetas, etiquetas, favoritos y listas de reproducción; cambiar el título o el artista y descargar partituras o carátulas; compartir la biblioteca entre ordenadores; la página de prueba del navegador, que sigue abriendo los archivos de uno en uno.

## Capabilities

### New Capabilities
- `biblioteca-canciones`: guarda las canciones en la app, las ordena en carpetas y cuenta lo que se practica cada una.

### Modified Capabilities
- `pantallas`: en la app hay tres pantallas y la primera es la biblioteca.
- `lectura-partituras`: en la app los archivos se añaden a la biblioteca; «Abrir partitura» queda en el navegador.
- `app-escritorio`: el recorrido sin conexión empieza añadiendo una canción.
- `app-windows`: tras instalar, la app enseña la biblioteca.

## Impact

- `ui/src`: pantalla y lógica nuevas de la biblioteca, puente nuevo con la app, cuenta de lo practicado; cambios en `screen.ts`, `preparation.ts`, `playback-panel.ts`.
- `desktop/src`: almacén, controlador y protocolo de la biblioteca; `Bridge`, `Main.cpp`, `CMakeLists.txt` (módulo `juce_cryptography`, que ya forma parte de JUCE) y `desktop/protocol/`.
- Datos nuevos en el ordenador del usuario, junto a `settings.json`. `README.md`.
