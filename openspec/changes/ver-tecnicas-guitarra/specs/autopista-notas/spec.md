## ADDED Requirements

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

## MODIFIED Requirements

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
