# autopista-notas Specification

## Purpose

Muestra las notas de la pista de guitarra o bajo elegida en una autopista en 3D, para que el usuario vea qué cuerda y qué traste tocar y en qué momento.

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
- **WHEN** el usuario elige la batería
- **THEN** el minimapa no se ve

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
La app SHALL permitir decidir si la cuerda más grave va abajo o arriba. Al principio va abajo. La elección se mantiene al cambiar de pista y de archivo.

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

### Requirement: Aviso en la pista de batería
Si la pista elegida es de batería, la app SHALL mostrar, en lugar de la autopista, un texto que diga que su vista aún no existe.

#### Scenario: Elegir la batería
- **GIVEN** una guitarra elegida, con su autopista a la vista
- **WHEN** el usuario elige la batería
- **THEN** la autopista desaparece y ve un texto que dice que la vista de batería aún no existe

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
