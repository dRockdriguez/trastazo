## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: No duplicar archivos idénticos
Si un archivo tiene exactamente el mismo contenido que el de una canción de la biblioteca, la app no SHALL añadirlo, aunque tenga otro nombre. Con «Añadir canciones» SHALL avisar de que ya está; vale también para dos iguales elegidos a la vez. Con «Añadir carpeta» SHALL contarlo en el resumen.

#### Scenario: El mismo archivo con otro nombre
- **GIVEN** `demo.gp` en la biblioteca
- **WHEN** el usuario añade `copia.gp`, con el mismo contenido
- **THEN** ve un aviso que nombra `copia.gp` y sigue habiendo una sola canción

#### Scenario: Dos iguales a la vez
- **WHEN** el usuario elige en la misma vez dos archivos idénticos
- **THEN** se añade una sola canción y se avisa del otro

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
