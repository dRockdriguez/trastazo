# Proposal

## Why

Para practicar una canción, trastazo necesita primero leer su partitura y saber qué pista toca el usuario y cuáles lo acompañarán. Es la primera función de la app y la base de las siguientes.

## What Changes

- Abrir un archivo de Guitar Pro del ordenador: `.gp3`, `.gp4`, `.gp5`, `.gpx` o `.gp`.
- Ver el título, el artista y todas las pistas, cada una con su nombre e instrumento.
- Activar o desactivar cada pista, también las de voz y teclado. Una pista activada es la que sonará de acompañamiento. Al abrir están todas activadas.
- Elegir, aparte, la pista que se va a tocar: guitarra, bajo o batería. Se ven sus compases, el tempo inicial y, en guitarra y bajo, la afinación.
- Avisar si el archivo no se puede leer, sin perder la partitura abierta, y si no hay ninguna pista que se pueda tocar.
- Conservar todos los cambios de tempo de la canción.

**Queda fuera:**

- El sonido. Los interruptores guardan la elección, pero no se oirán hasta que exista el acompañamiento.
- Recordar la elección al cerrar la app.
- Dibujar las notas.
- Tener una biblioteca.
- Editar partituras.

## Capabilities

### New Capabilities

- `lectura-partituras`: abrir archivos de Guitar Pro, mostrar sus datos, conservar el tempo y avisar cuando no se pueden leer.
- `seleccion-pistas`: activar las pistas del acompañamiento y elegir la que toca el usuario.

### Modified Capabilities

Ninguna.

## Impact

- Primer código de la app: un proyecto TypeScript nuevo con su herramienta de tests.
- Dependencia nueva: alphaTab (MPL-2.0), para leer los archivos.
- No toca audio ni JUCE.
