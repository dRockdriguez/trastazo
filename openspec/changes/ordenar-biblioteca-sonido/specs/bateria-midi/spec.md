# Spec Delta

## MODIFIED Requirements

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

## RENAMED Requirements

- FROM: `### Requirement: Escuchar mi batería`
- TO: `### Requirement: Escuchar la batería`
