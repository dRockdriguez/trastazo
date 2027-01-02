# bateria-midi Specification

## Purpose

Permite tocar la pista de batería con una batería electrónica conectada por MIDI: elegirla, asignar sus pads, puntuar cada golpe y oírlo por la app.

## Requirements

### Requirement: Elegir la batería
En el panel Sonido de la app de escritorio SHALL poder elegirse una batería en «Entrada», en el grupo «MIDI», entre los aparatos MIDI de entrada conectados. La app SHALL recordar la elegida y los pads cambiados, y MUST NOT elegir ninguna por su cuenta.

#### Scenario: Aparece al conectarla
- **GIVEN** la app abierta sin ningún aparato MIDI
- **WHEN** el usuario conecta una batería
- **THEN** aparece en «Entrada», en «MIDI», sin reiniciar la app

#### Scenario: Se recuerda
- **GIVEN** una batería elegida, conectada y con un pad asignado a otra pieza
- **WHEN** el usuario cierra la app y la vuelve a abrir
- **THEN** la batería sigue elegida y en uso, y el pad conserva su pieza

#### Scenario: No se puede abrir
- **WHEN** el usuario elige una batería que da un error al abrirse, por ejemplo porque la usa otro programa
- **THEN** la app dice que no se ha podido abrir y se puede elegir otra

### Requirement: Asignación inicial de los pads
La app SHALL asignar de entrada: bombo 35 y 36; caja 37, 38 y 40; charles cerrado 22 y 42; charles abierto 26 y 46; charles pisado 44; tom agudo 48 y 50; tom medio 45 y 47; tom de suelo 41, 43 y 58; crash 49, 52, 55 y 57; ride 51, 53 y 59. Los demás números no tienen pieza. Varios pueden ir a la misma pieza.

#### Scenario: El panel dice qué pieza es
- **GIVEN** una batería elegida y el panel Sonido abierto
- **WHEN** el usuario golpea un pad que manda el 38 y otro que manda el 25
- **THEN** el panel dice que el primero es «Caja» y que el segundo no tiene ninguna pieza

#### Scenario: Parche y aro
- **WHEN** el usuario golpea el parche (38) y el aro (40) de la caja
- **THEN** los dos cuentan como caja

### Requirement: Cambiar la pieza de un pad
La app SHALL permitir elegir una pieza y asignársela al pad que se golpee a continuación, y volver a la asignación inicial de todos los pads. Las piezas son bombo, caja, charles cerrado, charles abierto, charles pisado, tom agudo, tom medio, tom de suelo, crash y ride.

#### Scenario: Asignar y deshacer
- **GIVEN** un pad que manda el 48, asignado a «Tom agudo»
- **WHEN** el usuario elige «Tom medio», pide asignarlo y golpea el pad
- **THEN** el pad pasa a ser del tom medio, y el panel lo dice
- **AND** al pulsar «Volver a la asignación inicial» vuelve a ser del tom agudo

#### Scenario: Cancelar
- **GIVEN** la app esperando un golpe para asignar
- **WHEN** el usuario cancela o cierra el panel y después golpea un pad
- **THEN** la asignación no cambia

### Requirement: Cuándo se puntúa la batería
La app SHALL puntuar los golpes solo en el juego, con una pista de batería y una batería elegida como entrada y conectada, con «Escuchar mi instrumento» encendido o apagado. Sin batería conectada o en el navegador MUST NOT haber destellos ni porcentajes en esas pistas, y todo MUST seguir como sin esta función. Las pistas de guitarra y bajo MUST NOT cambiar.

#### Scenario: Con y sin sonido
- **GIVEN** una pista de batería en el juego y la batería conectada
- **WHEN** se tocan los mismos golpes con «Escuchar mi instrumento» encendido y apagado
- **THEN** los porcentajes son los mismos

#### Scenario: Sin batería o en el navegador
- **WHEN** no hay batería conectada, o la app está abierta en el navegador
- **THEN** la pista de batería no muestra destellos, porcentajes ni guion, y la autopista y la canción se comportan como antes

#### Scenario: Pista de guitarra
- **GIVEN** la batería conectada y una pista de guitarra o bajo en el juego
- **WHEN** el usuario golpea un pad
- **THEN** los porcentajes y destellos de la guitarra no cambian

#### Scenario: Otra entrada elegida
- **GIVEN** una pista de batería en el juego y la batería enchufada, con una entrada de audio elegida
- **WHEN** el usuario golpea un pad
- **THEN** no hay destellos ni porcentajes, y la canción sigue sonando

### Requirement: Qué es un golpe acertado
Una nota de batería SHALL acertarse si se golpea un pad de su pieza a menos de 150 ms de su momento, antes o después, medidos en tiempo real a cualquier velocidad. Si no, SHALL fallarse. Se mira la hora a la que llega el golpe; la fuerza MUST NOT contar.

#### Scenario: A tiempo y fuera de tiempo
- **WHEN** se pide la caja y se golpea la caja 140 ms antes o 140 ms después
- **THEN** la nota es correcta
- **AND** golpear otra pieza, no golpear nada o golpear a 160 ms la deja incorrecta

#### Scenario: Media velocidad
- **GIVEN** la canción al 50 %
- **WHEN** la pieza correcta se golpea 140 ms reales después de su momento, y otra, 160 ms reales después del suyo
- **THEN** la primera es correcta y la segunda incorrecta

#### Scenario: Golpe flojo
- **WHEN** la pieza correcta se golpea a tiempo con la menor fuerza
- **THEN** la nota es correcta

### Requirement: Cada golpe vale para una sola nota
Cada golpe SHALL contar para una sola nota, y cada pieza pedida a la vez SHALL contar por separado.

#### Scenario: Dos notas y un golpe
- **GIVEN** dos notas de caja separadas 100 ms
- **WHEN** se golpea la caja una sola vez, entre las dos
- **THEN** una es correcta y la otra incorrecta

#### Scenario: Tres piezas a la vez
- **GIVEN** bombo, caja y charles en el mismo instante
- **WHEN** se tocan el bombo y el charles y falta la caja
- **THEN** hay dos correctas y una incorrecta

### Requirement: Charles
El charles cerrado y el abierto SHALL valer igual entre sí. El charles pisado SHALL acertarse solo con el pad de pisado, y ese pad MUST NOT acertar el cerrado ni el abierto.

#### Scenario: Abierto o cerrado
- **WHEN** se pide el charles cerrado y se golpea el abierto, o al revés
- **THEN** la nota es correcta

#### Scenario: Pisado
- **WHEN** se pide el charles pisado y se golpea el charles con la baqueta
- **THEN** la nota es incorrecta
- **AND** con el pie es correcta

### Requirement: Lo que no cuenta
Los golpes de adorno de la partitura y los sonidos que no se dibujan MUST NOT contar en los porcentajes, dar destello ni consumir un golpe.

#### Scenario: Flam y cencerro
- **GIVEN** un compás con un flam de caja y un cencerro
- **WHEN** se toca solo el golpe principal de la caja
- **THEN** hay una correcta y ninguna incorrecta

### Requirement: Destello al acertar un golpe
Al acertar, SHALL verse un destello del color de la pieza en su sitio de la línea, menos de 0,1 s después de que llegue el golpe, también si llega antes del momento de la nota. Al fallar MUST NOT haber ninguna señal en la autopista.

#### Scenario: Acierto y fallo
- **WHEN** se acierta la caja y se falla el ride
- **THEN** sale un destello del color de la caja en su carril
- **AND** el ride no da destello ni otra señal

#### Scenario: Golpe adelantado
- **WHEN** la caja se golpea 140 ms antes de su momento
- **THEN** el destello sale menos de 0,1 s después del golpe, no al llegar la nota

#### Scenario: Bombo
- **WHEN** se acierta el bombo
- **THEN** el destello, del color del bombo, cruza la línea como su barra

### Requirement: Porcentajes de la batería
Con una pista de batería y la batería conectada, el juego SHALL mostrar los porcentajes de correctas e incorrectas con las mismas reglas que la guitarra: sin decimales y sumando 100, guion antes de la primera nota, cada paso por la línea cuenta una vez y la cuenta se pone a cero en los mismos casos.

#### Scenario: Bucle, salto y pausa
- **GIVEN** un bucle de 10 notas
- **WHEN** se aciertan 5 en la primera vuelta y 10 en la segunda
- **THEN** se ve 75 % de correctas y 25 % de incorrectas
- **AND** las notas saltadas hacia delante no cuentan, ni la que no ha llegado a la línea al pausar

#### Scenario: Golpe adelantado y pausa
- **GIVEN** una nota golpeada 100 ms antes de su momento
- **WHEN** la canción se pausa antes de que llegue a la línea
- **THEN** esa nota no cuenta

#### Scenario: Cambio de pista
- **WHEN** el usuario cambia de pista, vuelve al principio o abre otra canción
- **THEN** se ve un guion

### Requirement: Batería que se desconecta
Si la batería elegida se desconecta con la app abierta, la app SHALL decirlo con su nombre en la pantalla que se vea, dejar de puntuar, apagar «Escuchar mi instrumento» y seguir con la canción. Al volver a conectarla SHALL usarla sin elegirla otra vez. Si al abrir la app no está, SHALL avisar igual, y la lista la muestra como no conectada.

#### Scenario: Desconectar y volver a conectar
- **GIVEN** la canción en marcha con una pista de batería
- **WHEN** el usuario desconecta la batería y la vuelve a conectar
- **THEN** primero ve el aviso y la canción sigue; después el aviso desaparece y los golpes vuelven a contar
- **AND** las notas que pasaron sin batería no cuentan como incorrectas

#### Scenario: Abrir sin ella
- **GIVEN** una batería guardada que no está conectada
- **WHEN** el usuario abre la app
- **THEN** ve un aviso que la nombra, y al conectarla desaparece y funciona

### Requirement: La leyenda explica el destello de la batería
En la app de escritorio, la leyenda de batería SHALL explicar que el brillo es un golpe acertado.

#### Scenario: Leyenda
- **WHEN** el usuario mira la leyenda con una pista de batería en la app de escritorio
- **THEN** hay una entrada que explica el destello, que no aparece en el navegador

### Requirement: Escuchar la batería
Con una batería elegida, «Escuchar mi instrumento», apagado al abrir la app, SHALL hacer sonar cada golpe con los sonidos de batería de la canción, como la pieza asignada al pad, con la canción en marcha o parada. Apagado MUST NOT sonar. Un pad sin pieza MUST NOT sonar.

#### Scenario: Encendido y apagado
- **GIVEN** la batería conectada, una salida elegida y la canción parada
- **WHEN** el usuario golpea la caja con el botón apagado y después encendido
- **THEN** la primera vez no suena nada y la segunda suena una caja

#### Scenario: Reasignado
- **GIVEN** el pad de la caja asignado a «Crash»
- **WHEN** se golpea con el botón encendido
- **THEN** suena un crash

#### Scenario: Charles abierto, cerrado y pisado
- **WHEN** se golpean los pads de charles cerrado, abierto y pisado
- **THEN** cada uno suena distinto, como su pieza

### Requirement: Cómo suenan los pads
Un golpe más fuerte SHALL sonar más que uno flojo. Cerrar o pisar el charles SHALL cortar el sonido del abierto. En un redoble rápido SHALL sonar todos los golpes.

#### Scenario: Fuerza
- **WHEN** se golpea la caja con intensidad 40 y después con 120
- **THEN** el segundo golpe suena más fuerte

#### Scenario: Cerrar el charles
- **GIVEN** el charles abierto sonando
- **WHEN** llega un golpe de charles cerrado o pisado
- **THEN** el abierto se corta

#### Scenario: Redoble
- **WHEN** llegan 20 golpes de caja separados 30 ms
- **THEN** suena un ataque por cada uno

### Requirement: Retardo de la batería
La app MUST NOT añadir más de un bloque de audio de retardo (unos 1,5 ms con 64 muestras) entre la llegada de un golpe y su sonido, aparte del que tengan el módulo y la interfaz.

#### Scenario: Primer bloque
- **GIVEN** bloques de 64 muestras y «Escuchar mi instrumento» encendido
- **WHEN** llega un golpe antes de que se pida un bloque
- **THEN** su sonido empieza en ese bloque

### Requirement: Volumen de la batería
El volumen «Mi instrumento» y el principal SHALL cambiar el volumen de los pads.

#### Scenario: A la mitad y a cero
- **GIVEN** «Escuchar mi instrumento» encendido
- **WHEN** el usuario pone «Mi instrumento» o el principal al 50 % y después al 0 %
- **THEN** el mismo golpe suena a la mitad de amplitud y después no suena
