# reproduccion Specification

## Purpose

Permite avanzar por la canción, pararla, volver al principio y saber en qué compás se está, con independencia de la pista que se mire.

## Requirements

### Requirement: Reproducir y pausar
La app SHALL tener botones para reproducir y pausar. Al pausar se para todo, y al seguir continúa en el mismo punto, después de la cuenta atrás si está activada.

#### Scenario: Pausar y seguir
- **GIVEN** una canción que se reproduce desde el principio, al 100 % y sin cuenta atrás
- **WHEN** el usuario pausa en el segundo 3,000, espera 10 segundos y vuelve a reproducir
- **THEN** durante la pausa las notas no se mueven y la canción sigue en el segundo 3,000
- **AND** un segundo después de volver a reproducir está en el 4,000

#### Scenario: Seguir con cuenta atrás
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, en pausa en el segundo 3,000, con la cuenta atrás activada
- **WHEN** el usuario vuelve a reproducir y pasan 3 segundos
- **THEN** la canción ha estado 2 segundos quieta en el 3,000 y ahora está en el 4,000

### Requirement: Volver al principio
La app SHALL tener un botón para volver al principio de la canción, también si hay un trozo marcado. Si la canción está en marcha, no hay cuenta atrás.

#### Scenario: Volver desde la mitad
- **GIVEN** una canción en pausa en el segundo 9,000
- **WHEN** el usuario pulsa el botón de volver al principio
- **THEN** la canción está en el segundo 0,000 y en el compás 1

#### Scenario: Volver mientras se reproduce
- **GIVEN** una canción que se reproduce y va por el segundo 9,000
- **WHEN** el usuario pulsa el botón de volver al principio
- **THEN** la canción sigue reproduciéndose, desde el segundo 0,000

#### Scenario: Volver con un trozo marcado
- **GIVEN** una canción en pausa en el segundo 9,000, con un trozo del segundo 4,000 al 10,000
- **WHEN** el usuario pulsa el botón de volver al principio
- **THEN** la canción está en el segundo 0,000 y el trozo sigue marcado

### Requirement: Pararse al final
Al terminar el último compás que se toca, la reproducción SHALL pararse, salvo que se esté repitiendo un trozo que acaba ahí. Al reproducir una canción terminada, SHALL empezar en el principio del trozo marcado o, si no hay, en el de la canción.

#### Scenario: Final de la canción
- **GIVEN** una partitura de 8 compases en 4/4 a 120 pulsos por minuto, en la que los 4 primeros se repiten, al 100 % y sin cuenta atrás
- **WHEN** se reproduce desde el principio y pasan 30 segundos
- **THEN** la canción está parada en el segundo 24,000

#### Scenario: Reproducir otra vez
- **GIVEN** una canción que ha terminado, sin ningún trozo marcado
- **WHEN** el usuario pulsa reproducir
- **THEN** empieza de nuevo desde el segundo 0,000

#### Scenario: Reproducir otra vez con un trozo
- **GIVEN** una canción que ha terminado, con un trozo del segundo 4,000 al 10,000
- **WHEN** el usuario pulsa reproducir
- **THEN** empieza desde el segundo 4,000

### Requirement: Ver el compás actual
La app SHALL mostrar el número del compás en el que está la canción. Es el número escrito en la partitura, así que en una repetición vuelve atrás.

#### Scenario: Compás en una repetición
- **GIVEN** una partitura de 8 compases en 4/4 a 120 pulsos por minuto, en la que los 4 primeros se repiten
- **WHEN** la canción pasa por los segundos 7,000, 9,000 y 17,000
- **THEN** se ven los compases 4, 1 y 5

### Requirement: Cambiar de pista sin perder el punto
Al elegir otra pista en la preparación y volver al juego, la canción SHALL seguir en el mismo punto, en pausa, y mostrar las notas o los golpes de la nueva.

#### Scenario: De guitarra a bajo
- **GIVEN** la guitarra elegida y la canción en pausa en el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, elige el bajo y pulsa «Tocar»
- **THEN** ve las notas del bajo y la canción sigue en el segundo 5,000

#### Scenario: De guitarra a batería y volver
- **GIVEN** la guitarra elegida y la canción en marcha en el segundo 5,000, al 100 % y sin cuenta atrás
- **WHEN** el usuario pasa a la batería desde la preparación, reproduce 1,5 segundos y vuelve a la guitarra del mismo modo
- **THEN** al pasar a la batería ve sus golpes y la canción está en el segundo 5,000, en pausa
- **AND** al volver ve las notas de la guitarra y la canción está en el segundo 6,500, en pausa

### Requirement: Abrir otro archivo
Al abrir otra partitura, la canción SHALL quedar al principio y en pausa. Si el archivo no se puede leer, no cambia nada.

#### Scenario: Otra partitura
- **GIVEN** una canción que va por el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, abre otra partitura, elige una pista y pulsa «Tocar»
- **THEN** la nueva está en el segundo 0,000 y en pausa

#### Scenario: Archivo ilegible
- **GIVEN** una canción que va por el segundo 5,000
- **WHEN** el usuario vuelve a la preparación y abre un archivo dañado
- **THEN** la app avisa, y al pulsar «Tocar» la canción anterior sigue en el segundo 5,000, con la misma pista elegida

### Requirement: Saltar a un compás
La app SHALL permitir saltar al principio de cualquier compás de los que se tocan. Si la canción está en marcha, sigue desde ahí sin cuenta atrás; si está en pausa, sigue en pausa.

#### Scenario: Saltar en pausa
- **GIVEN** una canción de 8 compases en 4/4 a 120 pulsos por minuto, sin repeticiones, en pausa en el segundo 1,000
- **WHEN** el usuario salta al compás 4
- **THEN** la canción está en el segundo 6,000 y en pausa

#### Scenario: Saltar en marcha
- **GIVEN** la misma canción en marcha en el segundo 1,000, con la cuenta atrás activada
- **WHEN** el usuario salta al compás 4 y pasa 1 segundo
- **THEN** la canción está en el segundo 7,000 y sigue en marcha

### Requirement: Repetir un trozo
La app SHALL permitir marcar un trozo de uno o más compases seguidos, en el orden en que se tocan. Al llegar al final del trozo, la canción SHALL volver a su principio, también si acaba en el último compás. Si al marcarlo la canción está fuera, va al principio del trozo.

#### Scenario: Del compás 5 al 3
- **GIVEN** una canción de 8 compases en 4/4 a 120 pulsos por minuto, sin repeticiones ni cuenta atrás, y el trozo de los compases 3 a 5, que va del segundo 4,000 al 10,000
- **WHEN** se reproduce desde el segundo 4,000 y pasan 7 segundos
- **THEN** la canción está en el segundo 5,000, en el compás 3 y en marcha

#### Scenario: Trozo sobre una repetición de la partitura
- **GIVEN** una canción de 8 compases en 4/4 a 120 pulsos por minuto que repite los 4 primeros, sin cuenta atrás
- **WHEN** el usuario marca el cuarto y el quinto compás de los que se tocan y reproduce
- **THEN** suenan los compases escritos 4 y 1, y después otra vez el 4

#### Scenario: Marcar con la canción fuera
- **GIVEN** la canción del primer escenario en el segundo 1,000
- **WHEN** el usuario marca los compases 3 a 5
- **THEN** la canción va al segundo 4,000, y sigue en marcha o en pausa, según estaba

#### Scenario: Marcar con la canción dentro
- **GIVEN** la canción del primer escenario en el segundo 5,000
- **WHEN** el usuario marca los compases 3 a 5
- **THEN** la canción no se mueve del segundo 5,000

#### Scenario: Trozo hasta el último compás
- **GIVEN** la canción del primer escenario con el trozo de los compases 7 y 8, del segundo 12,000 al 16,000
- **WHEN** se reproduce desde el segundo 12,000 y pasan 5 segundos
- **THEN** la canción está en el segundo 13,000 y sigue en marcha

#### Scenario: Saltar más allá del trozo
- **GIVEN** la canción del primer escenario en marcha, con el trozo de los compases 3 a 5
- **WHEN** el usuario salta al compás 7
- **THEN** la canción sigue hasta pararse en el segundo 16,000, y el trozo sigue marcado

### Requirement: Quitar la repetición
La app SHALL mostrar un botón «Quitar repetición» solo si hay un trozo marcado. Quitarlo no mueve la canción. Abrir otro archivo también quita el trozo; cambiar de pista, no.

#### Scenario: Quitar el trozo
- **GIVEN** una canción de 16 segundos en marcha y sin cuenta atrás, en el segundo 9,000, con un trozo del segundo 4,000 al 10,000
- **WHEN** el usuario pulsa «Quitar repetición» y pasan 2 segundos
- **THEN** la canción está en el segundo 11,000 y el botón ya no se ve

#### Scenario: Cambiar de pista y de archivo
- **GIVEN** una canción con un trozo marcado
- **WHEN** el usuario elige otra pista y después abre otro archivo y elige una pista
- **THEN** el trozo sigue marcado al cambiar de pista
- **AND** no hay ninguno en el archivo nuevo

### Requirement: Cambiar la velocidad
La app SHALL permitir elegir la velocidad con un control deslizante, del 50 al 100 % en pasos de 5. Al principio está al 100 %. Cambiarla no mueve la canción, y la elección se mantiene al cambiar de pista y de archivo. Los segundos de la canción son siempre los de la partitura al 100 %.

#### Scenario: Compás al 50 %
- **GIVEN** una canción con compases de 2 segundos, sin cuenta atrás y al 50 %
- **WHEN** se reproduce desde el principio
- **THEN** el compás 2 empieza a los 4 segundos

#### Scenario: Cambiar en marcha
- **GIVEN** una canción en marcha al 100 %, en el segundo 3,000
- **WHEN** el usuario elige el 50 % y pasan 2 segundos
- **THEN** justo al cambiar, la canción sigue en el segundo 3,000
- **AND** 2 segundos después está en el 4,000

#### Scenario: Valores del control
- **WHEN** el usuario recorre el control de un extremo a otro
- **THEN** pasa por 11 valores: 50, 55, 60, 65, 70, 75, 80, 85, 90, 95 y 100 %

#### Scenario: Notas a la vista
- **GIVEN** una canción al 50 % en el segundo 1,000
- **WHEN** hay una nota en el segundo 3,900 y otra en el 4,100
- **THEN** la autopista muestra la primera y todavía no la segunda

#### Scenario: Otra pista y otro archivo
- **GIVEN** la velocidad al 70 %
- **WHEN** el usuario elige otra pista y después abre otro archivo y elige una pista
- **THEN** la velocidad sigue al 70 % en los dos casos

### Requirement: Cuenta atrás
Con la cuenta atrás activada, la app SHALL contar un compás en pantalla, de mayor a menor, solo al pulsar «Reproducir». Las demás vueltas del trozo SHALL empezar al acabar la anterior, sin cuenta ni pausa. Mientras cuenta, la canción está quieta. Pausar cancela la cuenta sin mover la canción.

#### Scenario: Empezar un 4/4
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, en pausa en el segundo 0,000
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** ve 4, 3, 2 y 1, medio segundo cada uno, con la canción en el segundo 0,000
- **AND** 3 segundos después de pulsar, no se ve la cuenta y la canción está en el segundo 1,000

#### Scenario: Vuelta del trozo
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, con el trozo del segundo 4,000 al 10,000
- **WHEN** la canción llega al final del trozo
- **THEN** no se ve ninguna cuenta
- **AND** 1 segundo después de llegar al final, está en el segundo 5,000

#### Scenario: Pausar en una vuelta posterior
- **GIVEN** el mismo trozo, en su segunda vuelta
- **WHEN** el usuario pausa y vuelve a pulsar «Reproducir»
- **THEN** ve la cuenta atrás antes de seguir, y no en la vuelta siguiente

#### Scenario: Pausar durante la cuenta
- **GIVEN** una canción en el segundo 5,000, con la cuenta por el 2
- **WHEN** el usuario pausa
- **THEN** la cuenta desaparece y la canción queda en pausa en el segundo 5,000
- **AND** al reproducir otra vez, la cuenta empieza en el 4

#### Scenario: Batería
- **GIVEN** la pista de batería elegida
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** ve la cuenta atrás

### Requirement: Compás de la cuenta atrás
La cuenta SHALL tener tantos pulsos como indica el compás escrito en el punto donde empieza, aunque ese compás sea una anacrusa. SHALL ir al tempo de ese punto y a la velocidad elegida.

#### Scenario: Compás de 6/8
- **GIVEN** una canción a 120 negras por minuto, en pausa al principio de un compás de 6/8
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** se cuenta de 6 a 1, cada número dura 0,250 segundos y la cuenta dura 1,500

#### Scenario: Anacrusa
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto que empieza con una anacrusa de una negra
- **WHEN** el usuario la reproduce desde el principio
- **THEN** se cuenta de 4 a 1 y la cuenta dura 2,000 segundos

#### Scenario: Tempo y velocidad
- **GIVEN** una canción en 4/4 que pasa de 120 a 90 pulsos por minuto en el compás 3
- **WHEN** el usuario la reproduce desde el principio del compás 3, primero al 100 % y después al 50 %
- **THEN** la cuenta dura 2,667 segundos al 100 % y 5,333 al 50 %

### Requirement: Quitar la cuenta atrás
La app SHALL tener un botón que activa o desactiva la cuenta atrás. Al principio está activada, y la elección se mantiene al cambiar de pista y de archivo.

#### Scenario: Reproducir sin cuenta
- **GIVEN** una canción en pausa en el segundo 0,000
- **WHEN** el usuario desactiva la cuenta atrás, pulsa «Reproducir» y pasa 1 segundo
- **THEN** no ve ninguna cuenta y la canción está en el segundo 1,000

#### Scenario: Otra pista y otro archivo
- **GIVEN** la cuenta atrás desactivada
- **WHEN** el usuario elige otra pista y después abre otro archivo y elige una pista
- **THEN** la cuenta atrás sigue desactivada en los dos casos

### Requirement: Pausar y seguir con la barra espaciadora
En la pantalla de juego, la barra espaciadora SHALL hacer lo mismo que el botón «Reproducir» / «Pausar», con cualquier instrumento, en la app y en el navegador, sin volver a accionar el botón o control que se haya usado antes. Mantenerla pulsada SHALL contar como una sola pulsación. En la preparación y con un diálogo abierto NO SHALL poner en marcha la canción.

#### Scenario: Pausar y seguir
- **GIVEN** una canción que se reproduce sin cuenta atrás
- **WHEN** el usuario pulsa espacio en el segundo 3,000, espera 10 segundos y vuelve a pulsarlo
- **THEN** la canción ha estado quieta en el 3,000 y un segundo después está en el 4,000

#### Scenario: Cuenta atrás
- **GIVEN** una canción en 4/4 a 120 pulsos por minuto, en pausa, con la cuenta atrás activada
- **WHEN** el usuario pulsa espacio
- **THEN** se cuenta un compás antes de seguir
- **AND** si vuelve a pulsarlo durante la cuenta, la cuenta desaparece y la canción no se mueve

#### Scenario: Canción terminada
- **GIVEN** una canción que ha terminado
- **WHEN** el usuario pulsa espacio
- **THEN** empieza de nuevo, como con el botón

#### Scenario: Después de usar un control
- **GIVEN** el foco en «Metrónomo», en otro botón o en otro control del juego
- **WHEN** el usuario pulsa y suelta espacio
- **THEN** la canción se pausa o sigue y el control no cambia

#### Scenario: Tecla mantenida
- **GIVEN** una canción en pausa
- **WHEN** el usuario mantiene espacio pulsado y la tecla se repite
- **THEN** la canción se pone en marcha una sola vez

#### Scenario: Grabando
- **GIVEN** «Grabar vídeo» encendido
- **WHEN** el usuario pulsa espacio dos veces
- **THEN** la primera empieza la grabación y la segunda la termina

#### Scenario: Fuera del juego
- **GIVEN** la preparación, o la ventana «Tu vídeo» abierta
- **WHEN** el usuario pulsa espacio
- **THEN** la canción no se pone en marcha
