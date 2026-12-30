# sonido-cancion Specification

## Purpose

Permite oír en la app de Mac las pistas de la partitura mientras se toca, a la vez que llegan las notas por la autopista.

## Requirements

### Requirement: Oír las pistas activadas
Al reproducir en la app de Mac, SHALL sonar todas las pistas activadas, con sonidos generados a partir de la partitura y con el instrumento que indica cada una. También suenan las que no se pueden tocar, como voz o teclado, y la que toca el usuario.

#### Scenario: Cinco pistas
- **GIVEN** una partitura con guitarra, bajo, batería, voz y teclado, todas activadas y con la guitarra elegida para tocar
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** suenan las cinco, cada una con sus notas y su instrumento

#### Scenario: Notas ligadas, muertas y repeticiones
- **WHEN** suena una pista con una nota ligada, una nota muerta de una negra a 120 pulsos por minuto y un compás que se repite
- **THEN** la ligada suena una sola vez, hasta el final de la última
- **AND** la muerta dura 0,050 segundos como mucho
- **AND** las notas del compás suenan en cada repetición

### Requirement: Todas las piezas de la batería
Las pistas de percusión SHALL sonar con todas sus piezas, incluidas las que la autopista no dibuja.

#### Scenario: Cencerro
- **GIVEN** una batería con caja, cencerro y conga grave, que en la autopista solo muestra la caja
- **WHEN** se reproduce
- **THEN** suenan la caja, el cencerro y la conga grave, cada uno con su sonido y en su instante

### Requirement: Cada nota suena al llegar a la línea
Cada nota SHALL sonar en el instante que marca la partitura, con un error máximo de 1 ms en el audio generado, y oírse cuando llega a la línea de la autopista, con una diferencia máxima de 10 ms según el retardo que declara la salida. SHALL cumplirse también tras varios minutos.

#### Scenario: Primera nota
- **GIVEN** una canción sin cuenta atrás, con una nota en el segundo 0,000
- **WHEN** el usuario pulsa «Reproducir»
- **THEN** la nota suena entera desde su ataque, cuando está en la línea

#### Scenario: Tras cinco minutos
- **GIVEN** una interfaz cuyo reloj se adelanta 30 ms en 5 minutos respecto al del ordenador
- **WHEN** la canción lleva 300 segundos en marcha
- **THEN** la nota del segundo 300,000 se oye a 10 ms o menos de cuando llega a la línea

#### Scenario: Repetición con cambio de tempo
- **GIVEN** 4 compases en 4/4 que se repiten enteros, a 120 pulsos por minuto y a 90 desde el compás 3, con una nota al principio de cada compás
- **WHEN** se reproducen desde el principio, al 100 % y sin cuenta atrás
- **THEN** las notas de la segunda vuelta suenan a los 9,333, 11,333, 13,333 y 16,000 segundos

### Requirement: Encender y silenciar cada pista en marcha
La casilla «Activada» de una pista SHALL encenderla o silenciarla en 20 ms o menos dentro del audio generado, sin parar la canción ni cambiar las demás.

#### Scenario: Silenciar el bajo y volver a activarlo
- **GIVEN** una canción en marcha, con una nota larga de bajo sonando
- **WHEN** el usuario desactiva el bajo y lo activa medio segundo después, antes de que acabe la nota
- **THEN** el bajo se calla, las demás pistas y la canción siguen, y al activarlo la misma nota se vuelve a oír

#### Scenario: Silenciar la pista que se toca
- **GIVEN** la guitarra elegida para tocar
- **WHEN** el usuario la desactiva
- **THEN** la guitarra de la partitura no suena, sus notas siguen en la autopista y el instrumento del usuario se oye igual

### Requirement: Sin notas colgadas
Al pausar, saltar, volver al principio o llegar al final de un trozo, lo que sonaba SHALL apagarse en 20 ms o menos, sin chasquido. Al terminar la canción, las últimas notas SHALL extinguirse solas.

#### Scenario: Pausar con una nota larga
- **GIVEN** una nota de 4 segundos que ha empezado hace 1
- **WHEN** la canción se pausa
- **THEN** 20 ms después las pistas están en silencio, y siguen así durante la pausa

#### Scenario: Saltar y volver al principio
- **GIVEN** una canción en marcha con un acorde largo sonando
- **WHEN** el usuario salta a otro compás o pulsa «Volver al principio»
- **THEN** a los 20 ms no suena ninguna nota del acorde, y suenan las del punto nuevo

#### Scenario: Final de la canción
- **WHEN** la canción llega a su último segundo con notas sonando
- **THEN** cada una termina con su propia caída y, 10 segundos después, no suena ninguna

### Requirement: Cada vuelta empieza a tiempo
Al repetir un trozo, las notas de cada vuelta SHALL sonar en su instante, con un error máximo de 1 ms, sin que se acumule de una vuelta a otra. En cada vuelta suenan solo las notas que empiezan dentro del trozo.

#### Scenario: Cien vueltas
- **GIVEN** un trozo del segundo 4,000 al 10,000 con una nota en el 4,000 y otra en el 10,000, sin cuenta atrás y al 100 %
- **WHEN** se reproduce desde el segundo 4,000 y da 100 vueltas
- **THEN** la nota del segundo 4,000 suena al empezar y cada 6,000 segundos, y la última vuelta empieza a los 594,000
- **AND** la del segundo 10,000 no suena nunca

#### Scenario: Vueltas con cuenta atrás
- **GIVEN** el mismo trozo en 4/4 a 120 pulsos por minuto, con la cuenta atrás activada
- **WHEN** la canción llega al final del trozo
- **THEN** la nota del segundo 4,000 suena 2,000 segundos después, y mientras tanto no suena ninguna nota

### Requirement: Más lenta con el mismo tono
Al cambiar la velocidad, las notas SHALL conservar su tono y su duración escrita SHALL alargarse en la misma proporción. Cambiarla en marcha no corta ni repite las notas que suenan.

#### Scenario: Al 50 %
- **GIVEN** una nota La de 440 Hz, de 1 segundo, en el segundo 2,000
- **WHEN** la canción se reproduce desde el principio al 50 % y sin cuenta atrás
- **THEN** suena a los 4,000 segundos, dura 2 y sigue siendo un La de 440 Hz

#### Scenario: Cambiar en marcha
- **GIVEN** una nota larga sonando con la canción al 100 %
- **WHEN** el usuario pone el 70 %
- **THEN** la nota sigue sonando sin volver a empezar

### Requirement: La canción no depende de la guitarra
La canción SHALL sonar con la guitarra apagada, sin entrada y aunque falle el plugin. Sin ninguna salida en uso, SHALL avanzar igual, sin sonido.

#### Scenario: El plugin falla al tocar
- **GIVEN** la canción en marcha y la guitarra encendida
- **WHEN** el plugin deja de dar un sonido válido
- **THEN** la guitarra se calla y la canción sigue sonando

#### Scenario: Se pierde y vuelve la salida
- **GIVEN** la canción en marcha en el segundo 5,000
- **WHEN** la salida se desenchufa y vuelve a los 10 segundos
- **THEN** la canción avanza en silencio mientras falta, y al volver suena desde el segundo 15,000, sin soltar de golpe las notas pasadas

### Requirement: Canción y guitarra sin cortes
Al tocar durante 5 minutos con el plugin y la canción sonando, el sonido SHALL tener 0 cortes. Un corte es un bloque de audio que el sistema da por perdido o que tarda en calcularse más de lo que dura.

#### Scenario: Cinco minutos con ToneGrid
- **GIVEN** el Mac de David (M1 Pro), su interfaz M-Audio a 44100 Hz con bloques de 64 muestras, ToneGrid, la guitarra encendida y todas las pistas y el metrónomo activados
- **WHEN** toca durante 300 segundos de canción
- **THEN** hay 0 cortes de audio

### Requirement: Cambiar de sonido donde lo marca la partitura
Cada pista SHALL sonar, desde cada cambio de instrumento que marque la partitura, con el sonido nuevo. La primera nota escrita en la posición del cambio, o después, SHALL usar ya ese sonido. El cambio no afecta a las demás pistas.

#### Scenario: De limpia a distorsión
- **GIVEN** una guitarra en 4/4 a 120 pulsos por minuto, con una negra en cada pulso, que empieza limpia (programa 27) y cambia a distorsión (programa 30) al principio del compás 3
- **WHEN** se reproduce desde el principio, al 100 % y sin cuenta atrás
- **THEN** la nota del segundo 3,500 suena limpia
- **AND** la del segundo 4,000 y las siguientes suenan con distorsión

#### Scenario: Cambio a mitad de compás
- **GIVEN** la misma guitarra, con el cambio en el tercer pulso del compás 1
- **WHEN** se reproduce
- **THEN** las notas de los segundos 0,000 y 0,500 suenan limpias, y la del 1,000, con distorsión

#### Scenario: Varias voces y pentagramas
- **GIVEN** una pista con dos voces o dos pentagramas y un cambio escrito en uno de ellos
- **WHEN** se reproduce
- **THEN** las notas de toda la pista usan el sonido nuevo desde esa posición

### Requirement: Las notas que sonaban terminan con su sonido
Un cambio de sonido SHALL dejar que las notas que ya sonaban terminen con el sonido anterior, con su duración y su caída, sin cortarlas ni volver a atacarlas.

#### Scenario: Nota larga sobre el cambio
- **GIVEN** una nota limpia que dura del segundo 3,000 al 5,000 y otra de distinto tono, con distorsión, en el 4,000
- **WHEN** se reproduce
- **THEN** la primera suena limpia hasta el segundo 5,000 y cae sola
- **AND** el audio de la pista es la suma de las dos notas tocadas por separado, sin ningún salto añadido en el cambio

#### Scenario: Nota ligada sobre el cambio
- **GIVEN** una nota limpia ligada a otra que está después del cambio
- **WHEN** se reproduce
- **THEN** suena una sola vez, limpia hasta el final de la ligada

### Requirement: En cada punto, el sonido que le toca
Al saltar, volver al principio, repetir un trozo o pasar por una repetición de la partitura, cada nota SHALL sonar con el sonido que le corresponde por su posición escrita, sin que importe lo que haya sonado antes.

#### Scenario: Saltar por encima del cambio
- **GIVEN** la guitarra que cambia de limpia a distorsión en el compás 3
- **WHEN** el usuario salta del compás 1 al 4 y después vuelve al principio
- **THEN** el compás 4 suena con distorsión desde su primera nota y el 1 vuelve a sonar limpio

#### Scenario: Repetir un trozo con un cambio
- **GIVEN** la misma guitarra y un trozo con los compases 2 y 3
- **WHEN** da 3 vueltas
- **THEN** en las 3 el compás 2 suena limpio y el 3, con distorsión

#### Scenario: Repetición escrita
- **GIVEN** los compases 1 a 4 de esa guitarra entre signos de repetición
- **WHEN** suena la segunda vuelta
- **THEN** los compases 1 y 2 suenan limpios y los compases 3 y 4, con distorsión

### Requirement: Las pistas sin cambios suenan igual
Una pista cuya partitura no marca cambios SHALL sonar de principio a fin con su instrumento inicial, igual que antes de esta función. La percusión SHALL usar siempre su juego inicial.

#### Scenario: Pista sin cambios junto a otra que cambia
- **GIVEN** un bajo sin cambios (programa 33) y una guitarra que cambia en el compás 3
- **WHEN** se reproduce la canción
- **THEN** todas las notas del bajo suenan con el programa 33, con los mismos instantes, tonos e intensidades que antes

#### Scenario: Nombre en la lista de pistas
- **GIVEN** una pista que empieza con un instrumento y cambia a otro
- **WHEN** se abre la partitura
- **THEN** la lista de pistas muestra el nombre del instrumento inicial
