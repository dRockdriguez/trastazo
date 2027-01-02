# reconocimiento-notas Specification

## Purpose

Comprueba con la señal limpia de la guitarra o del bajo si el usuario toca cada nota que pide la partitura, lo celebra con un destello en la autopista y lo resume en porcentajes.

## Requirements

### Requirement: Cuándo se comprueba
La app de escritorio SHALL comprobar lo que se toca solo en el juego, con una pista de guitarra o bajo, una entrada de audio elegida y «Escuchar mi instrumento» encendido. En los demás casos MUST NOT mostrar destellos ni porcentajes, y todo MUST seguir como sin esta función. Las pistas de batería se puntúan aparte, como dice `bateria-midi`.

#### Scenario: Guitarra encendida
- **GIVEN** una pista de guitarra o de bajo en el juego y «Escuchar mi instrumento» encendido
- **WHEN** la canción avanza y una nota pasa por la línea
- **THEN** la nota se comprueba y cuenta en los porcentajes

#### Scenario: Sin marcas
- **WHEN** la guitarra está apagada en una pista de guitarra o bajo, o la app está abierta en el navegador
- **THEN** no aparece ningún destello ni porcentaje, tampoco un guion
- **AND** la autopista y el sonido se comportan como antes

#### Scenario: Apagar la guitarra con marcas a la vista
- **GIVEN** porcentajes a la vista
- **WHEN** el usuario apaga «Escuchar mi instrumento»
- **THEN** los porcentajes y los destellos desaparecen
- **AND** al encenderla otra vez se ven los porcentajes que había

#### Scenario: Batería elegida con pista de guitarra
- **GIVEN** una batería elegida, «Escuchar mi instrumento» encendido y una pista de guitarra en el juego
- **WHEN** la canción avanza
- **THEN** no hay destellos ni porcentajes, y la canción sigue sonando

### Requirement: Qué es un acierto
Una nota SHALL acertarse si suena su altura, según la afinación de la pista, y se ataca a menos de 150 ms de su momento, antes o después, en cualquier cuerda y traste. Si no, SHALL fallarse. El margen MUST ser de 150 ms reales a cualquier velocidad.

#### Scenario: Nota correcta a tiempo
- **WHEN** se pide un La2 y se ataca un La2 140 ms antes o 140 ms después de su momento
- **THEN** la nota es correcta

#### Scenario: Fallos
- **WHEN** se pide un La2 y se toca un La♯2, un La3, un La1, nada, o un La2 a 160 ms de su momento
- **THEN** la nota es incorrecta

#### Scenario: Media velocidad
- **GIVEN** la canción al 50 %
- **WHEN** la nota correcta se ataca 140 ms reales después de su momento, y otra, 160 ms reales después del suyo
- **THEN** la primera es correcta y la segunda incorrecta

#### Scenario: Afinación de la pista
- **GIVEN** una pista en Drop D con la 6.ª cuerda al aire
- **WHEN** se toca un Re2
- **THEN** la nota es correcta

### Requirement: Cada ataque vale para una sola nota
Cada ataque SHALL contar para una sola nota o acorde de la partitura.

#### Scenario: Dos iguales y un solo ataque
- **GIVEN** dos notas iguales seguidas, separadas 150 ms
- **WHEN** se ataca una sola vez, entre las dos
- **THEN** una es correcta y la otra incorrecta

#### Scenario: Roce antes de la nota
- **GIVEN** dos notas iguales seguidas, separadas 150 ms
- **WHEN** se roza la púa 40 ms antes de la única nota que se toca
- **THEN** solo una de las dos es correcta

### Requirement: Acordes
Un acorde SHALL contar como una sola nota, y SHALL acertarse si suena al menos el 70 % de sus notas comprobadas, atacadas a menos de 150 ms de su momento.

#### Scenario: Acorde de cuatro notas
- **WHEN** suenan tres de las cuatro notas pedidas
- **THEN** el acorde suma una sola nota correcta
- **AND** si suenan solo dos, suma una sola incorrecta

### Requirement: Notas que no se comprueban
Las notas muertas, las que llevan bending (también el previo) y las que no se vuelven a picar (notas ligadas, hammer-on, pull-off, ligado con la mano izquierda y destino de un slide ligado) MUST NOT contar en los porcentajes, dar un destello propio ni consumir un ataque. Las demás notas SHALL comprobarse como hasta ahora, también las que llevan otras técnicas.

#### Scenario: Notas muertas, ligados y slides
- **GIVEN** una pista con una nota muerta, un hammer-on, un pull-off y un slide ligado
- **WHEN** se reproducen y se aciertan las notas que sí se pican
- **THEN** la nota muerta y los destinos del hammer-on, del pull-off y del slide no brillan ni cambian los porcentajes
- **AND** las notas de origen brillan y cuentan

#### Scenario: Slide que se vuelve a picar
- **GIVEN** un slide en el que la nota de destino se pica
- **WHEN** pasa por la línea
- **THEN** la nota de destino cuenta en los porcentajes

#### Scenario: Acorde con una nota muerta
- **GIVEN** un acorde de tres notas y una muerta
- **WHEN** suenan las tres que no están muertas
- **THEN** el acorde suma una nota correcta

#### Scenario: Bending
- **GIVEN** una nota suelta con bending
- **WHEN** pasa por la línea, se toque bien o mal
- **THEN** no cambia los porcentajes ni da destello

#### Scenario: Acorde con bending
- **GIVEN** un acorde de tres notas, una de ellas con bending
- **WHEN** suenan las otras dos
- **THEN** el acorde suma una nota correcta y brillan solo esas dos
- **AND** si todas las notas de un acorde llevan bending, el acorde no cuenta

### Requirement: Calidad del reconocimiento
Con las grabaciones de David, la app SHALL reconocer al menos el 95 % de las notas sueltas y el 85 % de los acordes, y SHALL dar por buenas como mucho el 5 % de las notas equivocadas, el 10 % de los acordes equivocados y el 5 % de los ruidos (límites del prototipo 001).

#### Scenario: Medida con las tomas
- **WHEN** se mide el detector de la app con las ocho tomas del prototipo 001
- **THEN** notas ≥ 95 %, acordes ≥ 85 %, notas equivocadas aceptadas ≤ 5 %, acordes equivocados ≤ 10 % y ruidos ≤ 5 %

### Requirement: Solo cuenta la señal limpia
El plugin, su volumen, los demás volúmenes y la canción que suena por la app MUST NOT cambiar el resultado.

#### Scenario: Mismo ataque con otra mezcla
- **WHEN** la misma entrada se comprueba sin plugin, con un plugin, con el volumen a 0 y con la canción sonando
- **THEN** los resultados son los mismos

### Requirement: Sin perder fluidez ni sonido
Comprobar las notas MUST NOT causar cortes de audio ni bajar la autopista de 59 imágenes por segundo.

#### Scenario: Cinco minutos tocando
- **WHEN** David toca 5 minutos con ToneGrid y los destellos y porcentajes activos
- **THEN** hay 0 cortes y la autopista va a 59 imágenes por segundo o más

### Requirement: Destello al acertar
Al acertar, el cuadrado de la nota, en su cuerda y traste sobre la línea, SHALL dar un destello del color de su cuerda, distinguible del brillo que tiene cualquier nota al llegar a la línea. Al fallar MUST NOT haber ninguna señal en la autopista. La app MUST NOT mostrar ✓ ni ✗.

#### Scenario: Acierto y fallo
- **WHEN** se acierta una nota y se falla otra
- **THEN** la acertada da un destello del color de su cuerda, aunque sea corta y ya haya pasado la línea
- **AND** la fallada no da destello ni otra señal

#### Scenario: Acorde y cuerda al aire
- **WHEN** se acierta un acorde, o una nota al aire
- **THEN** brillan a la vez todos los cuadrados del acorde que no llevan bending
- **AND** la nota al aire brilla con su propia forma

#### Scenario: Se distingue con todos los colores
- **WHEN** se compara, en cada uno de los siete colores de cuerda, una nota en la línea con y sin destello
- **THEN** el destello se distingue a simple vista

### Requirement: Rapidez del destello
El destello SHALL verse menos de 0,2 s después del ataque.

#### Scenario: Guitarra, bajo y acordes
- **GIVEN** una interfaz con 64 muestras por bloque
- **WHEN** se acierta una nota de guitarra, una de bajo y un acorde
- **THEN** cada destello se ve en menos de 0,2 s desde el ataque

### Requirement: Porcentajes de correctas e incorrectas
En el juego SHALL verse siempre, también al parar o acabar la canción, el % de notas correctas y el de incorrectas sobre las comprobadas que han pasado por la línea. MUST ir sin decimales y sumar 100; el 100 % de correctas MUST verse solo sin ningún fallo. Antes de la primera nota comprobada MUST verse un guion en lugar de cada porcentaje.

#### Scenario: Ocho de diez
- **WHEN** hay 8 notas correctas y 2 falladas
- **THEN** se ve 80 % de correctas y 20 % de incorrectas

#### Scenario: Casi todas
- **WHEN** hay 999 correctas y 1 fallada
- **THEN** se ve 99 % de correctas y 1 % de incorrectas

#### Scenario: Sin notas todavía
- **WHEN** ninguna nota comprobada ha pasado por la línea
- **THEN** se ve un guion y ningún porcentaje

#### Scenario: Pausa antes de llegar
- **WHEN** la canción se para antes de que una nota llegue a la línea
- **THEN** esa nota no cuenta

#### Scenario: Canción acabada
- **WHEN** la canción acaba o se pausa
- **THEN** los porcentajes siguen a la vista, con las últimas notas incluidas

### Requirement: Cada paso por la línea cuenta una vez
Cada vez que una nota comprobada pasa por la línea SHALL contar una vez más, también en un bucle, al saltar atrás y en las notas pegadas al final de un trozo. Las notas saltadas hacia delante MUST NOT contar.

#### Scenario: Bucle de 10 notas
- **WHEN** en un bucle de 10 notas se aciertan 5 en la primera vuelta y 10 en la segunda
- **THEN** se ve 75 % de correctas y 25 % de incorrectas

#### Scenario: Nota pegada al final del trozo
- **GIVEN** un bucle con una nota 0,05 s antes del final
- **WHEN** se acierta o se falla esa nota
- **THEN** cuenta como correcta o incorrecta aunque el trozo ya haya vuelto a empezar, y si se acierta brilla

#### Scenario: Saltar adelante y atrás
- **WHEN** el usuario salta hacia delante y después hacia atrás
- **THEN** las notas saltadas no cuentan
- **AND** lo ya contado se queda y las notas que se tocan otra vez se suman

### Requirement: Cuándo se pone a cero la cuenta
La cuenta SHALL ponerse a cero al volver al principio, al reproducir otra vez una canción acabada, al cambiar de pista o al abrir otra canción. Pausar y seguir o cambiar la velocidad MUST NOT borrarla.

#### Scenario: Se conserva
- **GIVEN** 8 correctas y 2 falladas
- **WHEN** el usuario pausa, sigue y cambia la velocidad
- **THEN** se sigue viendo 80 % y 20 %

#### Scenario: Se borra
- **GIVEN** porcentajes a la vista
- **WHEN** el usuario vuelve al principio, reproduce otra vez la canción acabada, cambia de pista o abre otra canción
- **THEN** se ve un guion
- **AND** la primera nota de la nueva pasada cuenta, también sin cuenta atrás

### Requirement: La leyenda explica el brillo
En la app de escritorio, la leyenda de guitarra y bajo SHALL explicar el destello, sin entradas de ✓ ni ✗.

#### Scenario: Leyenda
- **WHEN** el usuario mira la leyenda con una pista de guitarra o de bajo en la app de escritorio
- **THEN** hay una entrada que dice que el brillo es una nota acertada
- **AND** no aparece ningún ✓ ni ✗
