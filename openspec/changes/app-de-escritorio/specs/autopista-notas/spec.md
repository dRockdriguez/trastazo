# autopista-notas Specification Delta

## MODIFIED Requirements

### Requirement: Ver las notas de la pista elegida
Al pasar al juego con una pista de guitarra o bajo, la app SHALL mostrar sus notas en una autopista en 3D, en la que vienen desde el fondo hacia una línea. Funciona con bajos de 4 y 5 cuerdas y guitarras de 6 y 7.

#### Scenario: Las notas se acercan a la línea
- **GIVEN** una guitarra elegida con una nota en el segundo 2,000
- **WHEN** la canción avanza del segundo 1,000 al 1,500
- **THEN** la nota está más cerca de la línea que antes, sin haber llegado

#### Scenario: Número de cuerdas
- **WHEN** el usuario elige un bajo de 4 cuerdas, uno de 5, una guitarra de 6 o una de 7 y pulsa «Tocar»
- **THEN** la autopista tiene 4, 5, 6 o 7 cuerdas
- **AND** cada nota aparece en la cuerda que indica la partitura
- **AND** el resultado se comprueba por separado para los cuatro instrumentos

### Requirement: Aviso si no se puede dibujar en 3D
Si no se puede dibujar en 3D, la app SHALL avisarlo con claridad en el lugar de la autopista.

#### Scenario: Navegador sin 3D
- **GIVEN** un navegador que no puede dibujar en 3D
- **WHEN** el usuario elige una pista de guitarra y pulsa «Tocar»
- **THEN** ve un aviso de que la autopista no se puede mostrar en ese navegador, y sigue viendo el panel de pistas
- **AND** al volver a la preparación ve la partitura, sus pistas y los datos de la elegida

### Requirement: Ver los golpes de la pista de batería
Al pasar al juego con una pista de batería, la app SHALL mostrar sus golpes en una autopista con el mismo fondo, las mismas rayas de compás y la misma línea que la de guitarra. Cada golpe SHALL llegar a la línea en el instante que marca la partitura, con un error máximo de 1 ms en el instante calculado. Funciona con los cinco formatos de Guitar Pro.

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
- **WHEN** el usuario abre cada archivo, elige la batería y pulsa «Tocar»
- **THEN** en los cinco ve los mismos golpes, en los mismos carriles y en los mismos instantes

### Requirement: Aviso de los sonidos que faltan
Los sonidos de la pista que no son de una batería normal SHALL quedar sin dibujar, y un aviso en el juego SHALL decir cuáles son, sin repetirlos. El aviso no tapa ni sustituye la autopista, y no aparece con una pista a la que no le falta ninguno.

#### Scenario: Cencerro y congas
- **GIVEN** una batería con caja, dos golpes de cencerro y uno de conga grave
- **WHEN** el usuario la elige y pulsa «Tocar»
- **THEN** ve la autopista solo con los golpes de caja
- **AND** el aviso nombra una vez el cencerro y una vez la conga grave

#### Scenario: Pista solo de congas
- **WHEN** el usuario elige una pista que solo tiene congas y pulsa «Tocar»
- **THEN** ve la autopista con sus siete carriles y sin golpes, y el aviso nombra las congas que faltan

#### Scenario: Pista sin sonidos que falten
- **GIVEN** el aviso a la vista
- **WHEN** el usuario vuelve a la preparación, elige una guitarra o una batería a la que no le falta ningún sonido y pulsa «Tocar»
- **THEN** el aviso no se ve

### Requirement: Leyenda de los símbolos
Debajo de la autopista, la app SHALL mostrar una leyenda que explique con un dibujo y un texto cada símbolo de la pista elegida: una para batería y otra para guitarra y bajo. Al principio está desplegada y se puede plegar.

#### Scenario: Leyenda de batería
- **WHEN** el usuario pasa al juego con la batería
- **THEN** la leyenda explica el bombo, la caja y los toms, los platos, las tres formas del charles, la línea donde se golpea y el principio de compás

#### Scenario: Leyenda de guitarra y bajo
- **WHEN** el usuario pasa al juego con una guitarra o un bajo
- **THEN** la leyenda explica el traste, la cuerda al aire, la nota muerta, la estela, el marco de los acordes, el hueco, los trastes de la mano y el principio de compás

#### Scenario: Plegar la leyenda
- **GIVEN** la leyenda plegada
- **WHEN** el usuario vuelve a la preparación, elige otra pista o abre otro archivo y pasa al juego
- **THEN** la leyenda sigue plegada

#### Scenario: Navegador sin 3D
- **WHEN** la autopista no se puede mostrar
- **THEN** la leyenda no se ve
