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
Si un archivo tiene exactamente el mismo contenido que el de una canción de la biblioteca, la app no SHALL añadirlo, aunque tenga otro nombre. Con «Añadir canciones» SHALL avisar de que ya está; vale también para dos iguales elegidos a la vez. Con «Añadir carpeta» SHALL contarlo en el resumen.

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
Las canciones, las carpetas, los datos de cada canción y su última pista elegida SHALL seguir igual al cerrar y volver a abrir la app, y al actualizarla.

#### Scenario: Volver a abrirla
- **GIVEN** una carpeta con una canción tocada una vez durante 40 s con el bajo elegido, y otra en «Sin carpeta»
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** ve las mismas dos canciones, la carpeta y los mismos datos
- **AND** al elegir la primera, el bajo ya está elegido y «Tocar» activado

#### Scenario: Biblioteca de la versión anterior
- **GIVEN** una biblioteca guardada por la versión anterior, con carpetas de un nivel y canciones con datos
- **WHEN** el usuario abre la versión nueva
- **THEN** ve las mismas carpetas, todas en el primer nivel, y las mismas canciones con sus datos en sus carpetas

### Requirement: Recordar la última pista elegida
Al abrir una canción, la app SHALL elegir la última pista que se eligió en ella. Si nunca se eligió ninguna, no SHALL elegir ninguna.

#### Scenario: Canciones distintas
- **GIVEN** el bajo elegido en una canción y ninguna pista elegida nunca en otra
- **WHEN** el usuario abre la segunda y después la primera
- **THEN** en la segunda falta elegir la pista y en la primera está elegido el bajo

### Requirement: Carpetas
El usuario SHALL poder crear, renombrar y borrar carpetas y subcarpetas a cualquier nivel. Cada canción SHALL estar en una carpeta o en «Sin carpeta», y SHALL poder moverse varias a la vez a cualquier carpeta. Dos carpetas creadas o renombradas a mano en el mismo sitio no SHALL llamarse igual; en sitios distintos sí pueden. Borrar una carpeta SHALL borrar también sus subcarpetas, pero no las canciones: pasan a «Sin carpeta». Si tiene subcarpetas, SHALL pedir confirmación.

#### Scenario: Mover varias
- **GIVEN** tres canciones en «Sin carpeta» y la carpeta «Rock»
- **WHEN** el usuario marca dos y las mueve a «Rock»
- **THEN** «Rock» tiene esas dos y «Sin carpeta», la otra

#### Scenario: Renombrar y borrar
- **GIVEN** la carpeta «Rock» con dos canciones y sin subcarpetas
- **WHEN** el usuario la renombra a «Directo» y después la borra
- **THEN** la carpeta ya no está, sin pedir confirmación, y las dos canciones están en «Sin carpeta» con sus datos

#### Scenario: Subcarpeta a mano
- **GIVEN** las carpetas «Rock» y «Jazz»
- **WHEN** el usuario crea «Solos» dentro de cada una
- **THEN** hay dos «Solos», una dentro de cada carpeta

#### Scenario: Borrar con subcarpetas
- **GIVEN** «Grupo» con una canción y dentro «Directo» con otra
- **WHEN** el usuario pide borrar «Grupo» y cancela, y después la pide borrar y confirma
- **THEN** tras cancelar sigue igual
- **AND** tras confirmar no están «Grupo» ni «Directo», y las dos canciones están en «Sin carpeta» con sus datos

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
Sin canciones, la zona de canciones SHALL mostrar centrados «Todavía no hay canciones», «Añade archivos de Guitar Pro sueltos o una carpeta entera.» y los botones «Añadir canciones» y «Añadir carpeta». No SHALL verse buscar, ordenar ni los botones de añadir de la cabecera.

#### Scenario: Primera vez
- **WHEN** el usuario abre la app sin ninguna canción
- **THEN** ve el mensaje y los dos botones centrados en la zona de canciones
- **AND** no ve buscar ni ordenar, y hay un solo «Añadir canciones» y un solo «Añadir carpeta»

#### Scenario: Al añadir la primera
- **WHEN** el usuario añade una canción
- **THEN** ve la lista, y en la cabecera buscar, ordenar y los dos botones de añadir

### Requirement: Añadir una carpeta completa
Junto a «Añadir canciones», «Añadir carpeta» SHALL permitir elegir una carpeta del ordenador y SHALL añadirla a la biblioteca con su nombre, todas sus subcarpetas a cualquier nivel, también las vacías, y cada partitura `.gp3`, `.gp4`, `.gp5`, `.gpx` o `.gp` en la suya. Los demás archivos, los archivos ocultos y las carpetas ocultas SHALL ignorarse sin avisar. La carpeta original y sus archivos nunca SHALL modificarse.

#### Scenario: Tres niveles y una vacía
- **GIVEN** la carpeta «Grupo» con `a.gp`, `Directo/b.gp5`, `Directo/2025/c.gpx`, una carpeta `Ideas` vacía, `notas.txt` y `.oculta/d.gp`
- **WHEN** el usuario la añade
- **THEN** la biblioteca tiene «Grupo», «Grupo/Directo», «Grupo/Directo/2025» y «Grupo/Ideas», con `a` en «Grupo», `b` en «Directo» y `c` en «2025»
- **AND** no hay canción `d`, ni carpeta «.oculta», ni ningún aviso sobre `notas.txt`

#### Scenario: Mismo nombre en sitios distintos
- **GIVEN** una carpeta con `Rock/Solos/a.gp` y `Jazz/Solos/b.gp`
- **WHEN** el usuario la añade
- **THEN** hay dos carpetas «Solos» distintas, con una canción cada una

#### Scenario: La original intacta
- **WHEN** el usuario añade una carpeta
- **THEN** sus archivos y carpetas conservan nombre, contenido y fecha de modificación, y no aparece ninguno nuevo

### Requirement: Completar carpetas y no crearlas sin partituras
Si al añadir una carpeta ya existe otra con el mismo nombre en el mismo sitio, SHALL completarse con lo que le falte. Si no hay ninguna partitura, la app SHALL decirlo y no SHALL crear carpetas.

#### Scenario: Añadirla dos veces
- **GIVEN** la carpeta «Grupo» ya añadida
- **WHEN** el usuario la vuelve a añadir sin haberla cambiado
- **THEN** las carpetas, las canciones y sus datos quedan igual

#### Scenario: Completar una carpeta
- **GIVEN** la carpeta «Grupo» ya añadida, y después una partitura nueva en la original
- **WHEN** el usuario la vuelve a añadir
- **THEN** solo se añade la partitura nueva, en «Grupo», sin carpetas repetidas

#### Scenario: Sin partituras
- **WHEN** el usuario añade una carpeta que solo tiene subcarpetas y archivos `.pdf`
- **THEN** ve que no hay ninguna partitura y la biblioteca no cambia

### Requirement: Canciones repetidas al añadir una carpeta
Una partitura con el mismo contenido que una canción de la biblioteca no SHALL duplicarse, y la canción SHALL conservar sus puntuaciones, sus veces tocada y su tiempo. Solo SHALL cambiar de carpeta si estaba en «Sin carpeta»: pasa a la que le toca. El mismo archivo en dos subcarpetas SHALL añadirse una sola vez y el resumen SHALL decirlo.

#### Scenario: Estaba sin carpeta o en otra
- **GIVEN** `a.gp` en «Sin carpeta» y `b.gp` en «Favoritas», las dos tocadas tres veces
- **WHEN** el usuario añade «Grupo», que contiene `a.gp` y `b.gp`
- **THEN** `a` está en «Grupo» y `b` sigue en «Favoritas», las dos con 3 veces y su mismo tiempo

#### Scenario: El mismo archivo en dos subcarpetas
- **WHEN** el usuario añade una carpeta con dos archivos idénticos en dos subcarpetas
- **THEN** hay una sola canción y el resumen dice 1 añadida y 1 repetida

### Requirement: Avance, cancelación y resumen
Mientras añade una carpeta, la app SHALL mostrar cuántas canciones lleva y cuántas faltan, con «Cancelar». Al cancelar SHALL conservar lo ya añadido y no SHALL añadir nada más. Al terminar, un resumen SHALL decir cuántas ha añadido, cuántas ya estaban y cuáles no se han podido leer. Con 500 partituras, el avance SHALL actualizarse y la app SHALL seguir respondiendo.

#### Scenario: Una dañada
- **WHEN** el usuario añade una carpeta con dos partituras válidas y `cortado.gp`, dañada
- **THEN** las dos válidas se añaden y el resumen dice 2 añadidas y nombra `cortado.gp`

#### Scenario: Cancelar a medias
- **GIVEN** una carpeta con 10 partituras, con 3 ya añadidas
- **WHEN** el usuario pulsa «Cancelar»
- **THEN** la biblioteca tiene esas 3 y no se añade ninguna más

#### Scenario: 500 partituras
- **WHEN** el usuario añade una carpeta con 500 partituras distintas
- **THEN** la cuenta de las que lleva y las que faltan cambia mientras avanza
- **AND** «Cancelar» responde a mitad y detiene el proceso

### Requirement: Carpetas en árbol
La biblioteca SHALL mostrar las carpetas en forma de árbol y cada carpeta con subcarpetas SHALL poder plegarse y desplegarse. Al elegir una carpeta SHALL verse sus canciones y las de sus subcarpetas.

#### Scenario: Elegir y plegar
- **GIVEN** «Grupo» con `a`, y dentro «Directo» con `b`
- **WHEN** el usuario elige «Grupo», después «Directo» y después pliega «Grupo»
- **THEN** ve primero `a` y `b`, después solo `b`, y al plegar «Directo» no se ve en la lista de carpetas

### Requirement: Franja de actualización en la biblioteca
En la biblioteca, el aviso de actualización SHALL ser una franja fina, centrada arriba del todo, y solo SHALL verse cuando hay algo que avisar: una versión nueva, con su número y «Actualizar», o que hay que mover la app a Aplicaciones.

#### Scenario: Con versión nueva y sin ella
- **WHEN** la biblioteca se abre con la 0.3.0 disponible, y después sin ninguna
- **THEN** primero la franja dice que está la 0.3.0, con «Actualizar», centrada por encima de la cabecera
- **AND** después no hay franja ni hueco en su lugar

#### Scenario: Hay que mover la app
- **GIVEN** la app abierta desde el instalador
- **WHEN** el usuario ve la biblioteca
- **THEN** la misma franja explica que hay que arrastrarla a Aplicaciones, sin «Actualizar»

### Requirement: Cabecera de la biblioteca
Con canciones, «Canciones» SHALL estar arriba a la izquierda, en la misma fila que buscar, ordenar, «Añadir canciones» y «Añadir carpeta».

#### Scenario: Una sola fila
- **GIVEN** una biblioteca con canciones en una ventana de 1440 por 820
- **WHEN** el usuario la mira
- **THEN** «Canciones», buscar, ordenar y los dos botones de añadir están en la misma fila, arriba

### Requirement: Columna de carpetas
Las carpetas SHALL verse en una sola columna, con los nombres alineados: «Todas», «Sin carpeta», las del usuario y, al final, «+ Nueva carpeta». Las subcarpetas SHALL seguir plegándose y desplegándose.

#### Scenario: Orden y plegado
- **GIVEN** las carpetas «Ensayo», con «Versiones» dentro, y «Directo»
- **WHEN** el usuario pliega «Ensayo» y la despliega
- **THEN** ve «Todas», «Sin carpeta», «Directo», «Ensayo» y «+ Nueva carpeta», y «Versiones» solo desplegada

### Requirement: Crear una carpeta desde la lista
Al pulsar «+ Nueva carpeta», SHALL convertirse en un campo de nombre con el cursor dentro. Intro o «Crear» SHALL crear la carpeta; Esc SHALL cerrarlo sin crear nada. Con un nombre que no vale SHALL salir el mismo aviso que antes y lo escrito SHALL conservarse.

#### Scenario: Crear y cancelar
- **WHEN** el usuario pulsa «+ Nueva carpeta», escribe «Verano» y pulsa Intro o «Crear»
- **THEN** se crea «Verano» y vuelve a verse «+ Nueva carpeta»
- **AND** si en lugar de eso pulsa Esc, no se crea nada

#### Scenario: Nombre que no vale
- **WHEN** el usuario intenta crear una carpeta llamada «Todas»
- **THEN** ve que ese nombre no vale, el campo sigue abierto con «Todas» y no se crea nada

### Requirement: Menú de la carpeta elegida
La carpeta elegida SHALL tener un menú «⋯» con «Crear subcarpeta», «Renombrar» y «Borrar», que sustituye a los botones y campos de debajo de la lista. «Todas» y «Sin carpeta» MUST NOT tenerlo. Borrar una carpeta con subcarpetas SHALL seguir pidiendo confirmación.

#### Scenario: Las tres acciones
- **GIVEN** la carpeta «Ensayo» elegida
- **WHEN** el usuario crea desde su menú la subcarpeta «Solos», la renombra a «Directo» y después la borra
- **THEN** «Solos» aparece dentro, la carpeta cambia de nombre y al borrarla, como tiene subcarpetas, se pide confirmación

#### Scenario: Sin menú
- **WHEN** el usuario elige «Todas» o «Sin carpeta»
- **THEN** no hay «⋯»

### Requirement: Barra para mover canciones
Sin canciones marcadas a la vista, la barra para mover MUST NOT verse. Con alguna SHALL verse centrada abajo, con cuántas son, la carpeta de destino, «Mover» y «Cancelar». Cuenta y mueve solo las marcadas a la vista. Al mover o cancelar SHALL desmarcarlas y desaparecer.

#### Scenario: Marcar y desmarcar
- **WHEN** el usuario marca una canción, marca otra y desmarca las dos
- **THEN** la barra dice «1 canción seleccionada», después «2 canciones seleccionadas» y al final no está

#### Scenario: Solo las que se ven
- **GIVEN** dos canciones marcadas y una búsqueda que solo muestra una
- **WHEN** el usuario pulsa «Mover»
- **THEN** la barra decía 1 y solo se mueve la que se veía

#### Scenario: Cancelar
- **WHEN** el usuario pulsa «Cancelar» con dos marcadas
- **THEN** quedan desmarcadas, la barra desaparece y no se mueve nada

#### Scenario: Lista larga
- **GIVEN** 60 canciones y una marcada, en una ventana de 1000 por 700
- **WHEN** el usuario recorre la lista hasta el final
- **THEN** la barra se ve siempre sin desplazarse y no tapa la última canción

### Requirement: Biblioteca sin perder funciones
Todo lo que se podía hacer en la biblioteca SHALL seguir pudiendo hacerse, también solo con el teclado. En una ventana de 1440 por 820 MUST NOT cortarse ni taparse nada, y en una de 1000 por 700 SHALL llegarse a todo. Los textos SHALL tener un contraste de al menos 4,5 a 1, o 3 a 1 en los grandes.

#### Scenario: Con el teclado
- **WHEN** el usuario, sin ratón, busca, ordena, añade, abre y quita canciones, crea, elige, pliega, renombra y borra carpetas y mueve canciones
- **THEN** puede hacerlo todo y ve dónde está el foco

#### Scenario: Tamaños y contraste
- **WHEN** se mide la biblioteca llena, vacía, con la franja, la barra de mover y el menú abierto, a 1440 por 820 y a 1000 por 700
- **THEN** no hay nada cortado, tapado ni inalcanzable, y ningún texto baja de su contraste mínimo
