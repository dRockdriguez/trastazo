# Spec Delta

## ADDED Requirements

### Requirement: Ver los golpes de la pista de batería
Al elegir una pista de batería, la app SHALL mostrar sus golpes en una autopista con el mismo fondo, las mismas rayas de compás y la misma línea que la de guitarra. Cada golpe SHALL llegar a la línea en el instante que marca la partitura, con un error máximo de 1 ms en el instante calculado. Funciona con los cinco formatos de Guitar Pro.

#### Scenario: Ritmo de charles, caja y bombo
- **GIVEN** un compás en 4/4 a 120 pulsos por minuto con el charles cerrado en las ocho corcheas, el bombo en las negras 1 y 3 y la caja en la 2 y la 4
- **WHEN** se reproduce desde el principio
- **THEN** al carril del charles llega un golpe cada 0,250 s, desde el 0,000 hasta el 1,750
- **AND** el bombo llega a los 0,000 y 1,000 s, y la caja, a los 0,500 y 1,500 s

#### Scenario: Dos golpes a la vez
- **WHEN** la partitura tiene en el mismo instante el charles y la caja, y en otro la caja y el bombo
- **THEN** los dos golpes de cada pareja llegan juntos a la línea y se ven los dos

#### Scenario: Repetición con cambio de tempo
- **GIVEN** una batería de 4 compases en 4/4 que se repiten enteros, a 120 pulsos por minuto y a 90 desde el compás 3, con un golpe al principio de cada compás
- **WHEN** se reproduce desde el principio
- **THEN** los golpes de la segunda vuelta llegan a los 9,333, 11,333, 13,333 y 16,000 s

#### Scenario: Los cinco formatos
- **GIVEN** el mismo ritmo de batería guardado en `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`
- **WHEN** el usuario abre cada archivo y elige la batería
- **THEN** en los cinco ve los mismos golpes, en los mismos carriles y en los mismos instantes

### Requirement: Carriles de la batería
La autopista de batería SHALL tener siempre siete carriles, de izquierda a derecha: charles, crash, caja, tom agudo, tom medio, tom de suelo y ride. Cada uno SHALL tener un color distinto y su nombre junto a la línea. El bombo no tiene carril: SHALL verse como una barra que cruza toda la carretera.

#### Scenario: Carriles fijos
- **GIVEN** una pista de batería que solo usa la caja
- **WHEN** el usuario la elige
- **THEN** ve los siete carriles en ese orden, con siete colores distintos y sus nombres

#### Scenario: Bombo
- **WHEN** pasa un golpe de bombo
- **THEN** se ve una barra que va del carril del charles al del ride

#### Scenario: Otros platos
- **WHEN** pasan un splash, un china y un segundo crash
- **THEN** los tres van al carril del crash

#### Scenario: Más de tres toms
- **GIVEN** una partitura con los seis toms de Guitar Pro
- **WHEN** pasan del más agudo al más grave
- **THEN** los dos primeros van al carril del tom agudo, los dos siguientes al del medio y los dos últimos al de suelo

### Requirement: Forma de los golpes de batería
Los platos SHALL verse redondos, y la caja y los toms, rectangulares. El charles abierto, el cerrado y el pisado SHALL distinguirse por su dibujo.

#### Scenario: Platos y tambores
- **WHEN** pasan un crash, un ride, una caja y un tom
- **THEN** los dos primeros son redondos y los otros dos, rectangulares

#### Scenario: Tres formas de tocar el charles
- **WHEN** pasan un charles abierto, uno cerrado y uno pisado con el pie
- **THEN** los tres van al carril del charles
- **AND** el abierto es un aro hueco, el cerrado va relleno y el pisado lleva una «P»

### Requirement: Carriles en uso
La autopista de batería SHALL mostrar brillantes los carriles que se tocan en el próximo segundo y medio, y casi transparentes los demás.

#### Scenario: Carril que se toca enseguida
- **GIVEN** una batería con un golpe de caja dentro de 1 segundo y uno de ride dentro de 2
- **WHEN** el usuario mira la autopista
- **THEN** el carril de la caja brilla y los otros seis se ven casi transparentes

### Requirement: Aviso de los sonidos que faltan
Los sonidos de la pista que no son de una batería normal SHALL quedar sin dibujar, y un aviso SHALL decir cuáles son, sin repetirlos. El aviso no tapa ni sustituye la autopista, y se quita al elegir una pista a la que no le falta ninguno.

#### Scenario: Cencerro y congas
- **GIVEN** una batería con caja, dos golpes de cencerro y uno de conga grave
- **WHEN** el usuario la elige
- **THEN** ve la autopista solo con los golpes de caja
- **AND** el aviso nombra una vez el cencerro y una vez la conga grave

#### Scenario: Pista solo de congas
- **WHEN** el usuario elige una pista que solo tiene congas
- **THEN** ve la autopista con sus siete carriles y sin golpes, y el aviso nombra las congas que faltan

#### Scenario: Pista sin sonidos que falten
- **GIVEN** el aviso a la vista
- **WHEN** el usuario elige una guitarra o una batería a la que no le falta ningún sonido
- **THEN** el aviso desaparece

### Requirement: Leyenda de los símbolos
Debajo de la autopista, la app SHALL mostrar una leyenda que explique con un dibujo y un texto cada símbolo de la pista elegida: una para batería y otra para guitarra y bajo. Al principio está desplegada y se puede plegar.

#### Scenario: Leyenda de batería
- **WHEN** el usuario elige la batería
- **THEN** la leyenda explica el bombo, la caja y los toms, los platos, las tres formas del charles, la línea donde se golpea y el principio de compás

#### Scenario: Leyenda de guitarra y bajo
- **WHEN** el usuario elige una guitarra o un bajo
- **THEN** la leyenda explica el traste, la cuerda al aire, la nota muerta, la estela, el marco de los acordes, el hueco, los trastes de la mano y el principio de compás

#### Scenario: Plegar la leyenda
- **GIVEN** la leyenda plegada
- **WHEN** el usuario elige otra pista o abre otro archivo
- **THEN** la leyenda sigue plegada

#### Scenario: Navegador sin 3D
- **WHEN** la autopista no se puede mostrar
- **THEN** la leyenda no se ve

## MODIFIED Requirements

### Requirement: Minimapa de la canción
Encima de la autopista SHALL verse la canción entera, con un bloque por cada compás en el orden en que se toca y una marca de por dónde va. Cada bloque SHALL ser más alto cuanto más se toque en ese compás de la pista elegida. El minimapa sirve también para moverse por la canción y marcar el trozo que se repite.

#### Scenario: Canción con repetición
- **GIVEN** una canción de 8 compases iguales de largo que repite los 4 primeros
- **WHEN** el usuario elige una pista de guitarra y la canción va por la mitad
- **THEN** el minimapa tiene 12 bloques y la marca está en el centro

#### Scenario: Pista de batería
- **GIVEN** una canción de 8 compases de 2 segundos, sin repeticiones, con más golpes de batería en el compás 2 que en el 1
- **WHEN** el usuario elige la batería
- **THEN** el minimapa tiene 8 bloques, y el segundo es más alto que el primero
- **AND** al pulsar el quinto, la canción salta al segundo 8,000
- **AND** al arrastrar del tercero al quinto, queda marcado el trozo del segundo 4,000 al 10,000

### Requirement: Elegir el orden de las cuerdas
La app SHALL permitir decidir si la cuerda más grave va abajo o arriba. Al principio va abajo. La elección se mantiene al cambiar de pista y de archivo. Con la batería, el botón que cambia el orden no aparece.

#### Scenario: Orden inicial
- **WHEN** el usuario abre la app y elige una guitarra
- **THEN** la cuerda más grave está abajo y la más aguda, arriba

#### Scenario: Cambiar el orden
- **GIVEN** la cuerda más grave abajo y la canción en el segundo 5,000
- **WHEN** el usuario cambia el orden
- **THEN** la cuerda más grave pasa arriba y la más aguda, abajo
- **AND** cada cuerda conserva su color y la canción sigue en el mismo punto

#### Scenario: Cambiar de pista y de archivo
- **GIVEN** la cuerda más grave arriba
- **WHEN** el usuario elige otra pista y después abre otro archivo y elige una pista
- **THEN** la cuerda más grave sigue arriba en los dos casos

#### Scenario: Pasar por la batería
- **GIVEN** una guitarra elegida, con la cuerda más grave arriba
- **WHEN** el usuario elige la batería y después vuelve a la guitarra
- **THEN** con la batería no ve el botón del orden
- **AND** con la guitarra lo ve otra vez, y la cuerda más grave sigue arriba

## REMOVED Requirements

### Requirement: Aviso en la pista de batería
**Reason**: La batería ya tiene su autopista.
**Migration**: Lo sustituye «Ver los golpes de la pista de batería».
