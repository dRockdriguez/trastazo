# lectura-partituras Specification

## Purpose

Permite abrir partituras de Guitar Pro del ordenador, ver sus datos y conservar la información de tempo que usarán las demás funciones de la app.

## Requirements

### Requirement: Abrir archivos de Guitar Pro
La app SHALL abrir archivos de Guitar Pro del ordenador del usuario en los formatos `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`: en el navegador, de uno en uno con «Abrir partitura»; en la app de escritorio, desde la biblioteca, después de añadirlos.

#### Scenario: Cada formato admitido
- **WHEN** el usuario abre un archivo válido de uno de los cinco formatos
- **THEN** la app muestra la partitura de ese archivo
- **AND** el resultado se comprueba por separado para `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`

### Requirement: Mostrar los datos de la partitura
La app SHALL mostrar el título, el artista y todas las pistas de la partitura abierta, cada una con su nombre e instrumento.

#### Scenario: Partitura con cinco pistas
- **WHEN** el usuario abre una partitura con título, artista y cinco pistas: guitarra, bajo, batería, voz y teclado
- **THEN** ve el título y el artista del archivo
- **AND** ve las cinco pistas, cada una con su nombre e instrumento

#### Scenario: Archivo sin título ni artista
- **WHEN** el usuario abre `ensayo.gp`, que no tiene título ni artista
- **THEN** ve `ensayo.gp` como título
- **AND** ve "Artista desconocido" como artista

### Requirement: Avisar si el archivo no se puede leer
Si el archivo está dañado o no es de Guitar Pro, la app SHALL mostrar un aviso claro y mantener la partitura que ya estaba abierta.

#### Scenario: Archivo dañado
- **GIVEN** una partitura abierta con una pista desactivada y otra elegida para tocar
- **WHEN** el usuario abre un archivo de Guitar Pro dañado
- **THEN** la app avisa de que no ha podido leer el archivo
- **AND** la partitura anterior sigue abierta con las mismas elecciones

#### Scenario: Archivo que no es de Guitar Pro
- **GIVEN** una partitura abierta
- **WHEN** el usuario abre un archivo de texto con el nombre cambiado a `.gp5`
- **THEN** la app avisa de que no ha podido leer el archivo
- **AND** la partitura anterior sigue abierta

### Requirement: Conservar los cambios de tempo
La app SHALL conservar todos los cambios de tempo de la canción, con su posición y su valor.

#### Scenario: Canción con tres tempos
- **WHEN** el usuario abre una partitura que empieza a 120 pulsos por minuto, pasa a 90 al principio del compás 3 y a 140 en la mitad del compás 5
- **THEN** la partitura abierta conserva los tres tempos: 120, 90 y 140
- **AND** cada uno está en su posición original
