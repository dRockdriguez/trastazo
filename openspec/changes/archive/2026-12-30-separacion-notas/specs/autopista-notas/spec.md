## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Límites de los compases
La autopista SHALL marcar con una raya el inicio de cada compás y el final del último, y las rayas SHALL acercarse con las notas.

#### Scenario: Compases en una repetición
- **GIVEN** una canción a 120 en 4/4 que repite los compases 1 a 4, con la separación al 100 %
- **WHEN** la canción está en el segundo 7
- **THEN** se ve una raya a 1 segundo, donde vuelve a empezar el compás 1, y otra a 3 segundos

### Requirement: Leyenda de los símbolos
Debajo de la autopista, la app SHALL mostrar una leyenda que explique con un dibujo y un texto cada símbolo de la pista elegida: una para batería y otra para guitarra y bajo. Al principio está desplegada y se puede plegar.

#### Scenario: Leyenda de batería
- **WHEN** el usuario pasa al juego con la batería
- **THEN** la leyenda explica el bombo, la caja y los toms, los platos, las tres formas del charles, la línea donde se golpea, el resalte de los próximos golpes y el principio de compás

#### Scenario: Leyenda de guitarra y bajo
- **WHEN** el usuario pasa al juego con una guitarra o un bajo
- **THEN** la leyenda explica el traste, la cuerda al aire, la nota muerta, la estela, el marco de los acordes, el hueco, los trastes de la mano, el resalte de la próxima nota y el principio de compás

#### Scenario: Plegar la leyenda
- **GIVEN** la leyenda plegada
- **WHEN** el usuario vuelve a la preparación, elige otra pista o abre otro archivo y pasa al juego
- **THEN** la leyenda sigue plegada

#### Scenario: Navegador sin 3D
- **WHEN** la autopista no se puede mostrar
- **THEN** la leyenda no se ve
