# autopista-notas Specification

## Purpose

Muestra la pista elegida, de guitarra, bajo o batería, en una autopista en 3D, para que el usuario vea qué cuerda y traste o qué pieza de la batería tocar y en qué momento.

## Requirements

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

### Requirement: Número de lo que toca ahora
Sobre las cuerdas SHALL verse solo el número de las notas que se tocan en ese momento. Cada nota SHALL quedarse en su cuerda, con su número, mientras suena, dure lo que dure. El hueco que avisa de dónde caerá la próxima nota SHALL ir sin número.

#### Scenario: Nota corta y nota larga
- **GIVEN** una nota de 0,25 segundos o de 1 segundo en el traste 7
- **WHEN** llega a su cuerda
- **THEN** se queda en ella con un 7 mientras suena, y después desaparece

#### Scenario: Acorde que viene detrás
- **WHEN** suena un acorde y falta medio segundo para el siguiente
- **THEN** sobre las cuerdas se ven los números del que suena
- **AND** los huecos del siguiente están vacíos

### Requirement: Estela de las notas largas
Las notas largas SHALL dejar una estela que dure lo mismo que la nota. Una nota ligada a la anterior alarga la estela y no aparece como nota nueva. Las notas cortas con bending, vibrato o slide SHALL llevar también estela. Las demás notas cortas MUST NOT llevarla.

#### Scenario: Nota larga
- **GIVEN** una canción a 120 pulsos por minuto con una nota de dos negras que empieza en el segundo 2,000
- **WHEN** la nota llega a la línea
- **THEN** su estela termina de pasar por la línea en el segundo 3,000

#### Scenario: Nota ligada
- **GIVEN** una canción a 120 pulsos por minuto con una negra en el segundo 2,000, ligada a otra negra
- **WHEN** se reproduce ese trozo
- **THEN** aparece una sola nota, con una estela que termina en el segundo 3,000

#### Scenario: Nota corta con técnica
- **GIVEN** tres notas de 0,1 s con bending, vibrato y slide, y otra de 0,1 s sin técnicas
- **WHEN** el usuario mira la autopista
- **THEN** las tres primeras llevan estela y la cuarta no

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
- **GIVEN** una canción a 120 en 4/4 que repite los compases 1 a 4, con la separación al 100 %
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
Si no se puede dibujar en 3D, la app SHALL avisarlo con claridad en el lugar de la autopista.

#### Scenario: Navegador sin 3D
- **GIVEN** un navegador que no puede dibujar en 3D
- **WHEN** el usuario elige una pista de guitarra y pulsa «Tocar»
- **THEN** ve un aviso de que la autopista no se puede mostrar en ese navegador, y sigue viendo el panel de pistas
- **AND** al volver a la preparación ve la partitura, sus pistas y los datos de la elegida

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
- **THEN** la leyenda explica el bombo, la caja y los toms, los platos, las tres formas del charles, la línea donde se golpea, el resalte de los próximos golpes y el principio de compás

#### Scenario: Leyenda de guitarra y bajo
- **WHEN** el usuario pasa al juego con una guitarra o un bajo
- **THEN** la leyenda explica el traste, la cuerda al aire, la nota muerta, la estela, el marco de los acordes, el hueco, los trastes de la mano, el resalte de la próxima nota y el principio de compás
- **AND** explica el bending, el bending previo, el vibrato, el slide, el hammer-on, pull-off y tapping, el palm mute y el armónico

#### Scenario: Plegar la leyenda
- **GIVEN** la leyenda plegada
- **WHEN** el usuario vuelve a la preparación, elige otra pista o abre otro archivo y pasa al juego
- **THEN** la leyenda sigue plegada

#### Scenario: Navegador sin 3D
- **WHEN** la autopista no se puede mostrar
- **THEN** la leyenda no se ve

### Requirement: Separación entre las notas
La app SHALL permitir elegir cuánto se separan las notas en la autopista con un control deslizante, «Separación», junto a «Velocidad», del 100 al 200 % en pasos de 10. La distancia entre dos notas SHALL crecer en la misma proporción que el porcentaje, y con ella las estelas y las rayas de compás. Vale para guitarra, bajo y batería, y solo cambia el dibujo.

#### Scenario: El doble de separación
- **GIVEN** una guitarra o una batería con dos notas seguidas separadas 0,250 s, una nota de guitarra de 1 segundo y dos rayas de compás a la vista
- **WHEN** la separación pasa del 100 al 200 %
- **THEN** la distancia entre las dos notas, la largura de la estela y la distancia entre las dos rayas son el doble

#### Scenario: Al 100 %, como antes
- **WHEN** la separación está al 100 %
- **THEN** dos notas separadas 1 segundo están a la misma distancia que antes de que existiera el control: 15 unidades de la escena

#### Scenario: Cada nota llega en su instante
- **GIVEN** una guitarra o una batería con una nota en el segundo 2,000
- **WHEN** la canción se reproduce con la separación al 100, al 150 y al 200 %
- **THEN** en los tres casos la nota está en la línea en el segundo 2,000, con un error máximo de 1 ms

#### Scenario: Mover el control con la canción en marcha
- **GIVEN** una canción en marcha en el segundo 5,000, con la separación al 100 %
- **WHEN** el usuario la pone al 200 % y pasa 1 segundo
- **THEN** la separación cambia en el siguiente fotograma
- **AND** la canción sigue en marcha y va por el segundo 6,000
- **AND** al motor de audio no le llega ninguna orden que mueva, pare o cambie la canción

#### Scenario: Cambiar la velocidad
- **GIVEN** la separación al 150 %
- **WHEN** el usuario baja la velocidad del 100 al 50 %
- **THEN** la separación sigue al 150 % y las notas están a la misma distancia unas de otras

### Requirement: Separación inicial y al cambiar de pista
La primera vez, la separación SHALL estar al 150 %. SHALL mantenerse al cambiar de pista, de archivo y de pantalla.

#### Scenario: Primera vez
- **WHEN** el usuario abre la app por primera vez, elige una pista y pulsa «Tocar»
- **THEN** el control «Separación» está al 150 % y la autopista se dibuja con esa separación

#### Scenario: Cambiar de pista, de archivo y de pantalla
- **GIVEN** la separación al 180 % con una guitarra
- **WHEN** el usuario vuelve a la preparación, elige la batería y pulsa «Tocar», y después abre otro archivo, elige una pista y pulsa «Tocar»
- **THEN** en los dos casos la separación sigue al 180 %, en el control y en la autopista

### Requirement: Antelación con que aparece una nota
Las notas, los golpes y las rayas de compás SHALL aparecer al fondo 4 segundos antes de llegar a la línea con la separación al 100 %, 2,667 al 150 % y 2 al 200 %. Son segundos de la canción a velocidad normal.

#### Scenario: Antelación con cada separación
- **GIVEN** una nota, un golpe de batería y una raya de compás en el segundo 10,000
- **WHEN** la separación está al 100, al 150 y al 200 %
- **THEN** se ven por primera vez en los segundos 6,000, 7,333 y 8,000 de la canción, con un error máximo de 1 ms

#### Scenario: Con la velocidad al 50 %
- **GIVEN** la separación al 200 % y la velocidad al 50 %
- **WHEN** aparece una nota al fondo
- **THEN** tarda 4 segundos en llegar a la línea

### Requirement: Luces con la misma antelación
La separación SHALL NOT cambiar cuándo se encienden las luces: las cuerdas y los carriles en uso, 1,5 segundos antes de tocarlos; los huecos, 1 segundo antes; y los trastes de la mano, con las notas de los próximos 3 segundos.

#### Scenario: Cuerdas, carriles y huecos
- **GIVEN** una nota de guitarra pisada, o un golpe de caja, en el segundo 10,000 y nada antes
- **WHEN** la separación está al 100, al 150 y al 200 %
- **THEN** en los tres casos la cuerda y el carril están apagados en el segundo 8,400 y encendidos en el 8,600
- **AND** el hueco de la guitarra no se ve en el segundo 8,900 y se ve en el 9,100

#### Scenario: Trastes de la mano
- **GIVEN** una guitarra cuya primera nota va en el traste 5 y llega en el segundo 10,000
- **WHEN** la separación está al 100, al 150 y al 200 %
- **THEN** en los tres casos no hay trastes iluminados en el segundo 6,900, y en el 7,100 se iluminan del 5 al 8

### Requirement: Siguiente nota resaltada
La próxima nota que hay que tocar SHALL llevar un borde blanco y más brillo que las demás que vienen. En un acorde SHALL resaltarse todas sus notas, y en batería, todos los golpes del mismo instante. Ninguna otra nota SHALL ir resaltada. En pausa o en la cuenta atrás sobre una nota, la próxima es esa.

#### Scenario: Pasa a la siguiente al llegar a la línea
- **GIVEN** una guitarra con una nota de 1 segundo en el segundo 2,000 y otras en los segundos 2,500 y 3,000
- **WHEN** la canción pasa por los segundos 1,900 y 2,010
- **THEN** en el 1,900 solo está resaltada la primera
- **AND** en el 2,010 solo está resaltada la del 2,500, aunque la primera sigue sonando

#### Scenario: Acorde
- **GIVEN** un acorde de tres notas, una de ellas al aire, y una nota suelta detrás
- **WHEN** el acorde es lo próximo que hay que tocar
- **THEN** están resaltadas sus tres notas, y la suelta no

#### Scenario: Golpes a la vez
- **GIVEN** una batería con bombo, charles y caja en el mismo instante y otro charles 0,250 s después
- **WHEN** esos tres golpes son lo próximo que hay que tocar
- **THEN** están resaltados los tres, y el segundo charles no

#### Scenario: Parado sobre una nota
- **GIVEN** la canción en pausa o en la cuenta atrás en el segundo 2,000, en el que empieza una nota
- **WHEN** el usuario mira la autopista
- **THEN** esa nota es la resaltada

#### Scenario: Saltar, repetir y volver al principio
- **GIVEN** una canción de 8 compases de 2 segundos con una nota en cada segundo
- **WHEN** la canción salta al segundo 8,000, empieza otra vuelta de un trozo que va del 4,000 al 10,000 o vuelve al principio
- **THEN** se resalta la nota del segundo 8,000, del 4,000 o del 0,000, y ninguna otra

### Requirement: Intensidad según la distancia
Las notas que suenan y la resaltada SHALL verse con toda su intensidad. Las que vienen detrás SHALL verse menos intensas que la resaltada, y ninguna SHALL verse más intensa que otra que llega antes. Vale también para su brillo.

#### Scenario: Semicorcheas a 160
- **GIVEN** una guitarra o una batería con semicorcheas a 160 pulsos por minuto, una cada 0,094 s
- **WHEN** la separación está al 100, al 150 y al 200 %
- **THEN** la resaltada se ve al 100 % de intensidad y todas las posteriores, a menos
- **AND** de la más cercana a la más lejana, la intensidad y el brillo bajan o se mantienen, y nunca suben

#### Scenario: Al fondo
- **WHEN** una nota que no es la próxima acaba de aparecer al fondo
- **THEN** se ve con la misma intensidad que tenían antes las del fondo, alrededor del 12 %

### Requirement: Ver el bending
Con guitarra o bajo, la estela de una nota con bending SHALL subir y bajar en los instantes que marca la partitura, también cuando el bending sigue en una nota ligada, con un error máximo de 1 ms en cada punto. SHALL mostrar cuánto se estira, en tonos (¼, ½, ¾, 1, 1¼, 1½…), en cada altura máxima que alcanza. La nota SHALL conservar su traste y su cuerda.

#### Scenario: Bending de un tono y vuelta
- **GIVEN** a 120 pulsos por minuto, una negra en el segundo 2,000 que estira un tono en su primera mitad y vuelve en la segunda
- **WHEN** se mira la estela
- **THEN** está a la altura de la cuerda en el 2,000, en lo más alto en el 2,250 y otra vez a la altura de la cuerda en el 2,500
- **AND** junto a lo más alto se lee «1»

#### Scenario: Bending que sigue en una nota ligada
- **GIVEN** a 120 pulsos por minuto, una negra en el segundo 2,000 que estira un tono, ligada a otra negra sin cambios
- **WHEN** se mira la estela
- **THEN** llega arriba en el 2,500 y se mantiene arriba hasta el 3,000
- **AND** se ve una sola nota

#### Scenario: Cuánto se estira
- **WHEN** pasan bendings de medio tono, de un tono y de un tono y medio
- **THEN** se lee «½», «1» y «1½»

### Requirement: Distinguir el bending previo
Una nota que se estira antes de picarla SHALL llevar una flecha y su estela SHALL empezar ya arriba, desde que la nota aparece al fondo. Un bending normal MUST NOT llevar flecha.

#### Scenario: Previo y normal
- **GIVEN** una nota con bending previo de un tono y otra con bending normal de un tono, a 2 segundos de la línea
- **WHEN** el usuario mira la autopista
- **THEN** la primera lleva flecha y su estela empieza arriba
- **AND** la segunda no lleva flecha y su estela empieza a la altura de la cuerda

### Requirement: Ver el vibrato
La estela de una nota con vibrato SHALL ondular durante el tramo que lo lleva. La onda del vibrato amplio SHALL ser mayor que la del vibrato normal.

#### Scenario: Vibrato
- **GIVEN** una nota de un segundo con vibrato
- **WHEN** se mira la estela
- **THEN** sube y baja varias veces respecto a la altura de la cuerda

#### Scenario: Vibrato en la parte ligada
- **GIVEN** una nota sin vibrato de 0,5 s ligada a otra de 0,5 s con vibrato
- **WHEN** se mira la estela
- **THEN** es recta los primeros 0,5 s y ondula los siguientes

### Requirement: Ver el slide
La estela de un slide con destino SHALL ir desde su traste hasta el traste de destino y terminar en el instante de la nota de destino, con un error máximo de 1 ms. Un slide sin destino, de entrada o de salida, SHALL verse como un trazo corto en diagonal.

#### Scenario: Slide del traste 5 al 8
- **GIVEN** a 120 pulsos por minuto, un slide de una nota en el traste 5 en el segundo 2,000 a otra en el traste 8 en el 2,500
- **WHEN** se mira la estela
- **THEN** empieza en el traste 5 y llega al traste 8 en el segundo 2,500
- **AND** la nota de destino se ve en el traste 8

#### Scenario: Sin destino
- **WHEN** pasa una nota que entra deslizando desde abajo, u otra que sale deslizando hacia arriba o hacia abajo
- **THEN** cada una lleva un trazo corto en diagonal que dice de dónde viene o hacia dónde va

### Requirement: Ver las notas que no se pican con la púa
Las notas de hammer-on, pull-off y tapping SHALL verse más pequeñas que las demás, con una H, una P o una T.

#### Scenario: Hammer-on, pull-off y tapping
- **GIVEN** un hammer-on del traste 5 al 7, un pull-off del 7 al 5, una nota con tapping y un ligado con la mano izquierda
- **WHEN** pasan por la autopista
- **THEN** los destinos del hammer-on y del pull-off llevan H y P, y las otras dos T
- **AND** las cuatro son más pequeñas que las notas de origen

### Requirement: Ver el palm mute y los armónicos
Una nota con palm mute SHALL llevar la marca PM, y su estela, si la tiene, SHALL verse apagada. Un armónico SHALL verse como un rombo en vez de un cuadrado, con su número.

#### Scenario: Palm mute
- **GIVEN** dos notas de un segundo, una con palm mute
- **WHEN** el usuario mira la autopista
- **THEN** solo esa lleva PM y su estela es más tenue que la de la otra

#### Scenario: Armónico
- **WHEN** pasa un armónico en el traste 12
- **THEN** se ve un rombo con un 12, del color de su cuerda

### Requirement: Combinar técnicas
Una nota con varias técnicas SHALL mostrar todas. En un acorde, cada nota SHALL llevar solo las suyas. El tapping que la partitura asigna a todo el acorde SHALL verse en todas sus notas.

#### Scenario: Bending y vibrato
- **WHEN** pasa una nota con bending de un tono y vibrato
- **THEN** su estela sube, ondula y muestra «1»

#### Scenario: Acorde
- **GIVEN** un acorde de tres notas: una con bending, otra con vibrato y otra sin nada
- **WHEN** pasa por la autopista
- **THEN** solo la primera sube, solo la segunda ondula y la tercera se ve como una nota normal

### Requirement: Técnicas en cualquier formato y vista
Las técnicas SHALL verse con los cinco formatos de Guitar Pro (las que cada formato puede guardar), con la cuerda grave arriba o abajo y con cualquier separación. Los instantes MUST NOT cambiar con la separación.

#### Scenario: Cinco formatos
- **GIVEN** el mismo ejercicio de técnicas guardado en `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`
- **WHEN** se abre cada archivo
- **THEN** cada técnica que ese formato guarda se ve igual, en la misma nota y en el mismo instante

#### Scenario: Orden y separación
- **GIVEN** un bending con la separación al 100, al 150 y al 200 %
- **WHEN** se cambia el orden de las cuerdas
- **THEN** la estela sigue subiendo hacia arriba, en la cuerda que corresponde, y alcanza cada punto en el mismo instante
