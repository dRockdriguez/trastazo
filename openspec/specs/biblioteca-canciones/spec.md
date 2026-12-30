# biblioteca-canciones Specification

## Purpose

Guarda en la app las canciones de Guitar Pro del usuario, las ordena en carpetas y cuenta lo que se practica cada una.

## Requirements

### Requirement: La biblioteca es la primera pantalla de la app
En la app de escritorio, la primera pantalla SHALL ser la biblioteca. Al elegir una canción SHALL abrirse en la preparación, como al abrir su partitura: al principio, en pausa y con todas las pistas activadas. La preparación SHALL tener un botón para volver a la biblioteca. En el navegador no SHALL haber biblioteca.

#### Scenario: Elegir una canción y volver
- **GIVEN** una biblioteca con dos canciones
- **WHEN** el usuario elige una y después pulsa «Volver a la biblioteca»
- **THEN** primero ve la preparación con el título, el artista y las pistas de esa canción, sin «Abrir partitura»
- **AND** después ve la biblioteca con las dos canciones

#### Scenario: Navegador
- **WHEN** el usuario abre la página de prueba en el navegador
- **THEN** ve la preparación con «Abrir partitura», y ni la biblioteca ni «Volver a la biblioteca»

### Requirement: Añadir canciones
«Añadir canciones» SHALL permitir elegir uno o varios archivos `.gp3`, `.gp4`, `.gp5`, `.gpx` o `.gp`, y la app SHALL guardar una copia de cada uno. Los que no se puedan leer o guardar SHALL nombrarse en un aviso, y los demás SHALL añadirse igual. El archivo original nunca SHALL modificarse ni borrarse.

#### Scenario: Uno dañado entre varios
- **WHEN** el usuario elige a la vez dos archivos válidos y `cortado.gp`, que está dañado
- **THEN** los dos válidos aparecen en la biblioteca
- **AND** un aviso nombra `cortado.gp`

#### Scenario: Original borrado
- **GIVEN** una canción añadida
- **WHEN** se borra o se mueve el archivo original y el usuario la elige
- **THEN** se abre en la preparación y se puede tocar

### Requirement: No duplicar archivos idénticos
Si un archivo tiene exactamente el mismo contenido que el de una canción de la biblioteca, la app SHALL avisar de que ya está y no SHALL añadirlo, aunque tenga otro nombre. Vale también para dos iguales elegidos a la vez.

#### Scenario: El mismo archivo con otro nombre
- **GIVEN** `demo.gp` en la biblioteca
- **WHEN** el usuario añade `copia.gp`, con el mismo contenido
- **THEN** ve un aviso que nombra `copia.gp` y sigue habiendo una sola canción

#### Scenario: Dos iguales a la vez
- **WHEN** el usuario elige en la misma vez dos archivos idénticos
- **THEN** se añade una sola canción y se avisa del otro

### Requirement: Datos de cada canción
De cada canción, la biblioteca SHALL mostrar el título (o el nombre del archivo si no tiene), el artista (o «Artista desconocido»), los instrumentos que se pueden tocar (guitarra, bajo, batería), las veces tocada, el tiempo tocado y la última vez, que es «Nunca» si no ha sonado.

#### Scenario: Canción recién añadida
- **WHEN** el usuario añade `ensayo.gp`, sin título ni artista, con guitarra, batería y voz
- **THEN** ve «ensayo.gp», «Artista desconocido», «Guitarra» y «Batería», 0 veces, 0 s y «Nunca»

### Requirement: Contar el tiempo tocado
El tiempo tocado de una canción SHALL sumar el tiempo real durante el que está en marcha en el juego, incluidas las repeticiones de un trozo. No SHALL sumar en pausa ni durante la cuenta atrás.

#### Scenario: Pausa y media velocidad
- **GIVEN** una canción con 0 s tocados, sin cuenta atrás
- **WHEN** suena 10 segundos al 100 %, se pausa 30 segundos y suena 20 segundos al 50 %
- **THEN** el tiempo tocado es 30 s

#### Scenario: Cuenta atrás y repetición
- **GIVEN** un trozo de 6 segundos y una cuenta atrás de 2 segundos
- **WHEN** se cuenta, suenan dos vueltas completas seguidas y se pausa
- **THEN** el tiempo tocado aumenta 12 s

### Requirement: Contar las veces tocada
La canción SHALL sumar una vez al llegar a su final si desde la última vez que empezó ha sonado al menos el 50 % de su duración, sin contar dos veces el mismo punto. Empieza al abrirla, al volver al segundo 0 y al reproducirla después de terminar.

#### Scenario: Canción entera
- **GIVEN** una canción con 0 veces
- **WHEN** suena desde el principio hasta el final, con o sin pausas y a cualquier velocidad
- **THEN** tiene 1 vez, también si se vuelve a la preparación o a la biblioteca

#### Scenario: Saltar casi al final
- **WHEN** el usuario abre una canción de 100 segundos, salta al segundo 90 y la deja terminar
- **THEN** no suma ninguna vez

#### Scenario: Repetir un trozo y saltar al final
- **GIVEN** una canción de 100 segundos
- **WHEN** suena diez veces el trozo del segundo 0 al 10, se quita la repetición, se salta al 90 y termina
- **THEN** no suma ninguna vez y sí el tiempo

#### Scenario: Salir antes de acabar
- **WHEN** suena el 90 % de la canción y el usuario vuelve a la biblioteca
- **THEN** no suma ninguna vez

#### Scenario: La mitad justa
- **WHEN** en una canción de 100 segundos se salta al segundo 50 y se deja terminar
- **THEN** suma una vez

### Requirement: Conservar la biblioteca
Las canciones, las carpetas, los datos de cada canción y su última pista elegida SHALL seguir igual al cerrar y volver a abrir la app.

#### Scenario: Volver a abrirla
- **GIVEN** una carpeta con una canción tocada una vez durante 40 s con el bajo elegido, y otra en «Sin carpeta»
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** ve las mismas dos canciones, la carpeta y los mismos datos
- **AND** al elegir la primera, el bajo ya está elegido y «Tocar» activado

### Requirement: Recordar la última pista elegida
Al abrir una canción, la app SHALL elegir la última pista que se eligió en ella. Si nunca se eligió ninguna, no SHALL elegir ninguna.

#### Scenario: Canciones distintas
- **GIVEN** el bajo elegido en una canción y ninguna pista elegida nunca en otra
- **WHEN** el usuario abre la segunda y después la primera
- **THEN** en la segunda falta elegir la pista y en la primera está elegido el bajo

### Requirement: Carpetas
El usuario SHALL poder crear, renombrar y borrar carpetas de un solo nivel. Cada canción SHALL estar en una carpeta o en «Sin carpeta», y SHALL poder moverse varias a la vez. Borrar una carpeta no SHALL borrar sus canciones: pasan a «Sin carpeta».

#### Scenario: Mover varias
- **GIVEN** tres canciones en «Sin carpeta» y la carpeta «Rock»
- **WHEN** el usuario marca dos y las mueve a «Rock»
- **THEN** «Rock» tiene esas dos y «Sin carpeta», la otra

#### Scenario: Renombrar y borrar
- **GIVEN** la carpeta «Rock» con dos canciones
- **WHEN** el usuario la renombra a «Directo» y después la borra
- **THEN** la carpeta ya no está y las dos canciones están en «Sin carpeta» con sus datos

### Requirement: Quitar una canción
Quitar una canción SHALL pedir confirmación. Al confirmar, SHALL borrarse su copia y sus datos, pero no el archivo original. Al cancelar no SHALL cambiar nada.

#### Scenario: Cancelar y confirmar
- **GIVEN** una canción tocada tres veces
- **WHEN** el usuario pide quitarla y cancela, y después la pide quitar y confirma
- **THEN** tras cancelar sigue igual, y tras confirmar no está ni su copia
- **AND** el archivo original sigue en su sitio, y si se vuelve a añadir tiene 0 veces

### Requirement: Buscar
La búsqueda SHALL mostrar las canciones de todas las carpetas cuyo título o artista contenga el texto, sin distinguir mayúsculas ni tildes.

#### Scenario: Con tildes y en otra carpeta
- **GIVEN** «Canción del Árbol» en la carpeta «Rock», con «Sin carpeta» a la vista
- **WHEN** el usuario busca «cancion del arbol» o «ÁRBOL»
- **THEN** la ve en los dos casos

### Requirement: Ordenar
El usuario SHALL poder ordenar por título, artista (de la A a la Z), veces tocada (de más a menos) o última vez (de la más reciente a la más antigua, con las de «Nunca» al final). Los empates SHALL ordenarse por título.

#### Scenario: Cada orden
- **GIVEN** tres canciones con distintos títulos, artistas, veces y fechas, una sin tocar
- **WHEN** el usuario elige cada uno de los cuatro órdenes
- **THEN** la lista queda en el orden de ese criterio

### Requirement: Biblioteca rápida
Con 500 canciones, la biblioteca SHALL aparecer en menos de 1 segundo.

#### Scenario: 500 canciones
- **GIVEN** una biblioteca de 500 canciones
- **WHEN** el usuario abre la app
- **THEN** ve la lista en menos de 1 segundo

### Requirement: Copia que falta o está dañada
Si al elegir una canción su copia falta o está dañada, la app SHALL decirlo, nombrando la canción, y quedarse en la biblioteca. Las demás SHALL seguir funcionando.

#### Scenario: Copia borrada o cambiada
- **GIVEN** dos canciones, y la copia de una borrada o con otro contenido
- **WHEN** el usuario la elige y después elige la otra
- **THEN** ve el aviso de la primera sin salir de la biblioteca
- **AND** la otra se abre en la preparación

### Requirement: Biblioteca vacía
Sin canciones, la biblioteca SHALL explicar que se añade la primera con «Añadir canciones», eligiendo archivos de Guitar Pro.

#### Scenario: Primera vez
- **WHEN** el usuario abre la app sin ninguna canción
- **THEN** ve esa explicación y el botón «Añadir canciones»
