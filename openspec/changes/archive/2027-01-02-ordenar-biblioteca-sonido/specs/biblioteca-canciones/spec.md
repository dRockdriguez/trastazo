# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Biblioteca vacía
Sin canciones, la zona de canciones SHALL mostrar centrados «Todavía no hay canciones», «Añade archivos de Guitar Pro sueltos o una carpeta entera.» y los botones «Añadir canciones» y «Añadir carpeta». No SHALL verse buscar, ordenar ni los botones de añadir de la cabecera.

#### Scenario: Primera vez
- **WHEN** el usuario abre la app sin ninguna canción
- **THEN** ve el mensaje y los dos botones centrados en la zona de canciones
- **AND** no ve buscar ni ordenar, y hay un solo «Añadir canciones» y un solo «Añadir carpeta»

#### Scenario: Al añadir la primera
- **WHEN** el usuario añade una canción
- **THEN** ve la lista, y en la cabecera buscar, ordenar y los dos botones de añadir
