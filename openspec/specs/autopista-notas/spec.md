# autopista-notas Specification

## Purpose

Muestra la pista elegida, de guitarra, bajo o batería, en una autopista en 3D, para que el usuario vea qué cuerda y traste o qué pieza de la batería tocar y en qué momento.

## Requirements

### Requirement: Ver las notas de la pista elegida
Al elegir una pista de guitarra o bajo, la app SHALL mostrar sus notas en una autopista en 3D, en la que vienen desde el fondo hacia una línea. Funciona con bajos de 4 y 5 cuerdas y guitarras de 6 y 7.

#### Scenario: Las notas se acercan a la línea
- **GIVEN** una guitarra elegida con una nota en el segundo 2,000
- **WHEN** la canción avanza del segundo 1,000 al 1,500
- **THEN** la nota está más cerca de la línea que antes, sin haber llegado

#### Scenario: Número de cuerdas
- **WHEN** el usuario elige un bajo de 4 cuerdas, uno de 5, una guitarra de 6 o una de 7
- **THEN** la autopista tiene 4, 5, 6 o 7 cuerdas
- **AND** cada nota aparece en la cuerda que indica la partitura
- **AND** el resultado se comprueba por separado para los cuatro instrumentos

### Requirement: Cada nota llega en su momento
Cada nota SHALL llegar a la línea en el instante que marca la partitura, con un error máximo de 1 ms en el instante calculado, también si la canción cambia de tempo.

#### Scenario: Canción con tres tempos
- **GIVEN** una partitura en 4/4 con una nota en cada negra, que empieza a 120 pulsos por minuto, pasa a 90 al principio del compás 3 y a 140 en la mitad del compás 5
- **WHEN** se reproduce desde el principio
- **THEN** la primera nota del compás 3 llega a los 4,000 s y la segunda, a los 4,667 s
- **AND** la tercera nota del compás 5 llega a los 10,667 s y la cuarta, a los 11,095 s

#### Scenario: Ritmo con swing
- **GIVEN** un compás en 4/4 a 120 pulsos por minuto, con ocho corcheas y swing de corcheas
- **WHEN** se reproduce desde el principio
- **THEN** la primera nota llega a los 0,000 s, la segunda a los 0,333 s y la tercera a los 0,500 s

### Requirement: Las repeticiones se tocan
Las notas SHALL pasar en el orden en que se toca la canción, con sus repeticiones, casillas y saltos. Al volver a un compás se aplica el tempo que la partitura tiene escrito en ese punto.

#### Scenario: Trozo repetido
- **GIVEN** una partitura de 8 compases en 4/4 a 120 pulsos por minuto, en la que los 4 primeros se repiten
- **WHEN** se reproduce desde el principio
- **THEN** la primera nota del compás 1 llega a los 0,000 s y otra vez a los 8,000 s
- **AND** la primera nota del compás 5 llega a los 16,000 s

#### Scenario: Primera y segunda casilla
- **GIVEN** una partitura en la que el compás 1 se repite, con el compás 2 como primera casilla y el 3 como segunda
- **WHEN** se reproduce desde el principio
- **THEN** pasan las notas de los compases 1, 2, 1 y 3, en ese orden

#### Scenario: Salto al principio
- **GIVEN** una partitura de 3 compases, con "Fine" en el 2 y "Da Capo al Fine" en el 3
- **WHEN** se reproduce desde el principio
- **THEN** pasan las notas de los compases 1, 2, 3, 1 y 2, en ese orden

#### Scenario: Cambio de tempo dentro de una repetición
- **GIVEN** una partitura de 4 compases en 4/4 que se repiten enteros, a 120 pulsos por minuto y a 90 desde el compás 3
- **WHEN** se reproduce desde el principio
- **THEN** la segunda vuelta empieza a los 9,333 s
- **AND** en ella el compás 2 empieza a los 11,333 s, porque el tempo vuelve a ser 120

### Requirement: Cuerda y traste de cada nota
Cada cuerda SHALL tener un color distinto del de las demás, y cada nota SHALL llevar el color de su cuerda y el número de su traste.

#### Scenario: Notas en dos cuerdas
- **WHEN** pasan una nota en el traste 3 de la cuerda más grave y otra en el traste 12 de la más aguda
- **THEN** la primera muestra un 3 y la segunda, un 12
- **AND** cada una lleva el color de su cuerda, y los dos colores son distintos

#### Scenario: Cuerda al aire
- **WHEN** pasa una nota al aire
- **THEN** muestra un 0 y ocupa todo el ancho visible de la autopista

#### Scenario: Nota muerta
- **WHEN** pasa una nota muerta, que Guitar Pro escribe con una X
- **THEN** muestra una X en lugar del número de traste

### Requirement: Hueco de la próxima nota
Durante el segundo anterior a cada nota pisada, la autopista SHALL marcar en su cuerda el hueco donde caerá, con el número del traste o una X si es una nota muerta. El hueco y su número SHALL ganar intensidad según se acerca la nota. Las notas al aire no tienen hueco.

#### Scenario: Nota corta y nota larga
- **WHEN** faltan 0,5 segundos para una nota en el traste 7, dure lo que dure
- **THEN** su cuerda muestra un hueco en el traste 7 con un 7

#### Scenario: Huecos de un acorde
- **WHEN** faltan 0,5 segundos para un acorde con el traste 3 en una cuerda y el 5 en otra
- **THEN** cada cuerda muestra su hueco, uno con un 3 y el otro con un 5

#### Scenario: Hueco de una nota muerta
- **WHEN** faltan 0,5 segundos para una nota muerta pisada
- **THEN** su hueco muestra una X

#### Scenario: Notas seguidas en el mismo sitio
- **WHEN** van a caer dos notas en la misma cuerda y el mismo traste en menos de un segundo
- **THEN** se ve un solo hueco, con el texto de la primera

#### Scenario: Cuerda al aire que aún suena
- **WHEN** suena una nota al aire y faltan 0,5 segundos para una nota pisada en la misma cuerda
- **THEN** el hueco y su número se ven por delante de la cuerda que suena

#### Scenario: Nota que aún suena en el mismo sitio
- **WHEN** suena una nota larga y la siguiente va en la misma cuerda y el mismo traste
- **THEN** no hay hueco mientras suena la primera, que ya muestra su número

#### Scenario: La nota cae en su hueco
- **WHEN** la nota se superpone a su hueco
- **THEN** se lee un solo número

### Requirement: Estela de las notas largas
Las notas largas SHALL dejar una estela que dure lo mismo que la nota. Una nota ligada a la anterior alarga la estela y no aparece como nota nueva.

#### Scenario: Nota larga
- **GIVEN** una canción a 120 pulsos por minuto con una nota de dos negras que empieza en el segundo 2,000
- **WHEN** la nota llega a la línea
- **THEN** su estela termina de pasar por la línea en el segundo 3,000

#### Scenario: Nota ligada
- **GIVEN** una canción a 120 pulsos por minuto con una negra en el segundo 2,000, ligada a otra negra
- **WHEN** se reproduce ese trozo
- **THEN** aparece una sola nota, con una estela que termina en el segundo 3,000

### Requirement: Cuerdas en uso
La autopista SHALL mostrar brillantes las cuerdas que suenan o que se tocan en el próximo segundo y medio, y casi transparentes las demás.

#### Scenario: Cuerda que se toca enseguida
- **GIVEN** una pista cuya próxima nota va en la cuerda 5 y llega dentro de 1 segundo
- **WHEN** David mira la autopista
- **THEN** la cuerda 5 brilla y las demás se ven casi transparentes

### Requirement: Zona de la mano
La autopista SHALL iluminar los trastes que se alcanzan sin mover la mano para tocar lo más próximo: cuatro, o más si un acorde los necesita.

#### Scenario: Nota suelta
- **GIVEN** una pista cuya próxima nota va en el traste 5
- **WHEN** David mira la autopista
- **THEN** se iluminan los trastes 5 a 8

### Requirement: Límites de los compases
La autopista SHALL marcar con una raya el inicio de cada compás y el final del último, y las rayas SHALL acercarse con las notas.

#### Scenario: Compases en una repetición
- **GIVEN** una canción a 120 en 4/4 que repite los compases 1 a 4
- **WHEN** la canción está en el segundo 7
- **THEN** se ve una raya a 1 segundo, donde vuelve a empezar el compás 1, y otra a 3 segundos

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

### Requirement: Acordes
Las notas de un acorde SHALL llegar juntas a la línea y verse como un grupo.

#### Scenario: Acorde de tres notas
- **WHEN** pasa un acorde de tres notas
- **THEN** las tres llegan a la línea en el mismo instante
- **AND** se ven como un solo grupo, cada una con su cuerda y su traste

#### Scenario: Notas sueltas
- **WHEN** pasan dos notas seguidas que no suenan a la vez
- **THEN** no se ven como un grupo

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

### Requirement: Aviso si no se puede dibujar en 3D
Si el navegador no puede dibujar en 3D, la app SHALL avisarlo con claridad en el lugar de la autopista.

#### Scenario: Navegador sin 3D
- **GIVEN** un navegador que no puede dibujar en 3D
- **WHEN** el usuario elige una pista de guitarra
- **THEN** ve un aviso de que la autopista no se puede mostrar en ese navegador
- **AND** sigue viendo la partitura, sus pistas y los datos de la elegida

### Requirement: Moverse con el minimapa
Al pulsar un bloque del minimapa, la canción SHALL saltar al principio de ese compás. Al arrastrar, SHALL marcarse para repetir el trozo que va del bloque donde se empieza al bloque donde se suelta, en cualquiera de los dos sentidos. Mover el puntero 5 píxeles o más es arrastrar; menos es pulsar.

#### Scenario: Pulsar
- **GIVEN** un minimapa de 12 bloques de 2 segundos
- **WHEN** el usuario pulsa el quinto y mueve el puntero 4 píxeles antes de soltar
- **THEN** la canción va al segundo 8,000 y no se marca ningún trozo

#### Scenario: Arrastrar en los dos sentidos
- **GIVEN** un minimapa de 8 bloques de 2 segundos
- **WHEN** el usuario arrastra del tercer bloque al quinto o del quinto al tercero
- **THEN** en los dos casos queda marcado el trozo del segundo 4,000 al 10,000
- **AND** el minimapa muestra qué bloques forman el trozo

#### Scenario: Trozo de un solo compás
- **GIVEN** un minimapa de 8 bloques de 2 segundos
- **WHEN** el usuario mueve el puntero 5 píxeles sin salir del tercer bloque y suelta
- **THEN** queda marcado el trozo del segundo 4,000 al 6,000

### Requirement: Minimapa con teclado y lector de pantalla
El minimapa SHALL ser un control deslizante accesible que dice en qué compás está la canción. Las flechas derecha e izquierda SHALL saltar al principio del compás siguiente y del anterior.

#### Scenario: Flechas
- **GIVEN** el minimapa con el foco y la canción en pausa en el quinto bloque de 12, de 2 segundos cada uno
- **WHEN** el usuario pulsa la flecha derecha y después dos veces la izquierda
- **THEN** la canción pasa por los segundos 10,000, 8,000 y 6,000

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
