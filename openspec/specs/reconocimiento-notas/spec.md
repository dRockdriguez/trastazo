# reconocimiento-notas Specification

## Purpose

Comprueba con la señal limpia de la guitarra o del bajo si el usuario toca cada nota que pide la partitura, lo celebra con un destello en la autopista y lo resume en porcentajes.

## Requirements

### Requirement: Cuándo se comprueba
La app de escritorio SHALL comprobar lo que se toca solo en el juego, con una pista de guitarra o bajo y «Escuchar mi guitarra» encendido. En los demás casos MUST NOT mostrar marcas, y todo MUST seguir como sin esta función.

#### Scenario: Guitarra encendida
- **GIVEN** una pista de guitarra o de bajo en el juego y «Escuchar mi guitarra» encendido
- **WHEN** la canción avanza y una nota pasa por la línea
- **THEN** la nota queda marcada con ✓ o ✗

#### Scenario: Sin marcas
- **WHEN** la guitarra está apagada, la pista elegida es de batería o la app está abierta en el navegador
- **THEN** no aparece ninguna marca
- **AND** la autopista y el sonido se comportan como antes

#### Scenario: Apagar la guitarra con marcas a la vista
- **GIVEN** marcas en la autopista
- **WHEN** el usuario apaga «Escuchar mi guitarra»
- **THEN** las marcas desaparecen

### Requirement: Marca al pasar por la línea
Al pasar por la línea, cada nota comprobada SHALL quedar marcada con ✓ si se acierta o ✗ si se falla. La marca MUST llevar el símbolo, no solo un color.

#### Scenario: Nota corta
- **GIVEN** una nota de 0,1 s que ya ha pasado por la línea
- **WHEN** llega su resultado
- **THEN** la marca se ve en su cuerda y traste, sobre la línea, durante al menos 0,5 s

#### Scenario: Marcas que se pisan
- **GIVEN** la marca de una nota todavía a la vista
- **WHEN** llega la de una nota posterior que se dibujaría encima, entera o en parte
- **THEN** solo se ve la de la nota más reciente

#### Scenario: Canción en pausa antes de llegar
- **WHEN** la canción se para antes de que una nota llegue a la línea
- **THEN** esa nota no lleva marca

### Requirement: Qué es un acierto
Una nota SHALL acertarse si suena su altura, según la afinación de la pista, y se ataca a menos de 150 ms de su momento, antes o después, en cualquier cuerda y traste. Si no, SHALL fallarse. El margen MUST ser de 150 ms reales a cualquier velocidad.

#### Scenario: Nota correcta a tiempo
- **WHEN** se pide un La2 y se ataca un La2 140 ms antes o 140 ms después de su momento
- **THEN** la nota lleva ✓

#### Scenario: Fallos
- **WHEN** se pide un La2 y se toca un La♯2, un La3, un La1, nada, o un La2 a 160 ms de su momento
- **THEN** la nota lleva ✗

#### Scenario: Media velocidad
- **GIVEN** la canción al 50 %
- **WHEN** la nota correcta se ataca 140 ms reales después de su momento, y otra, 160 ms reales después del suyo
- **THEN** la primera lleva ✓ y la segunda ✗

#### Scenario: Afinación de la pista
- **GIVEN** una pista en Drop D con la 6.ª cuerda al aire
- **WHEN** se toca un Re2
- **THEN** la nota lleva ✓

### Requirement: Cada ataque vale para una sola nota
Cada ataque SHALL contar para una sola nota o acorde de la partitura.

#### Scenario: Dos iguales y un solo ataque
- **GIVEN** dos notas iguales seguidas, separadas 150 ms
- **WHEN** se ataca una sola vez, entre las dos
- **THEN** una lleva ✓ y la otra ✗

#### Scenario: Roce antes de la nota
- **GIVEN** dos notas iguales seguidas, separadas 150 ms
- **WHEN** se roza la púa 40 ms antes de la única nota que se toca
- **THEN** solo una de las dos lleva ✓

### Requirement: Acordes
Un acorde SHALL llevar una sola marca, y SHALL acertarse si suena al menos el 70 % de sus notas comprobadas, atacadas a menos de 150 ms de su momento.

#### Scenario: Acorde de cuatro notas
- **WHEN** suenan tres de las cuatro notas pedidas
- **THEN** el acorde lleva un solo ✓
- **AND** si suenan solo dos, lleva un solo ✗

### Requirement: Notas sin marca
Las notas muertas y las que no se vuelven a picar (notas ligadas, hammer-on, pull-off, ligado con la mano izquierda y destino de un slide ligado) MUST NOT llevar marca ni consumir un ataque.

#### Scenario: Notas muertas, ligados y slides
- **GIVEN** una pista con una nota muerta, un hammer-on, un pull-off y un slide ligado
- **WHEN** se reproducen
- **THEN** la nota muerta y los destinos del hammer-on, del pull-off y del slide no llevan marca
- **AND** las notas de origen, que sí se pican, la llevan

#### Scenario: Slide que se vuelve a picar
- **GIVEN** un slide en el que la nota de destino se pica
- **WHEN** pasa por la línea
- **THEN** la nota de destino lleva marca

#### Scenario: Acorde con una nota muerta
- **GIVEN** un acorde de tres notas y una muerta
- **WHEN** suenan las tres que no están muertas
- **THEN** el acorde lleva ✓

### Requirement: Rapidez de la marca
El ✓ SHALL verse menos de 0,2 s después del ataque, y el ✗ menos de 0,35 s después de que la nota pase por la línea.

#### Scenario: Guitarra, bajo y acordes
- **GIVEN** una interfaz con 64 muestras por bloque
- **WHEN** se acierta o se falla una nota de guitarra, una de bajo y un acorde
- **THEN** cada ✓ se ve en menos de 0,2 s desde el ataque
- **AND** cada ✗, en menos de 0,35 s desde que la nota pasa por la línea

### Requirement: Calidad del reconocimiento
Con las grabaciones de David, la app SHALL reconocer al menos el 95 % de las notas sueltas y el 85 % de los acordes, y SHALL dar por buenas como mucho el 5 % de las notas equivocadas, el 10 % de los acordes equivocados y el 5 % de los ruidos (límites del prototipo 001).

#### Scenario: Medida con las tomas
- **WHEN** se mide el detector de la app con las ocho tomas del prototipo 001
- **THEN** notas ≥ 95 %, acordes ≥ 85 %, notas equivocadas aceptadas ≤ 5 %, acordes equivocados ≤ 10 % y ruidos ≤ 5 %

### Requirement: Solo cuenta la señal limpia
El plugin, su volumen, los demás volúmenes y la canción que suena por la app MUST NOT cambiar el resultado.

#### Scenario: Mismo ataque con otra mezcla
- **WHEN** la misma entrada se comprueba sin plugin, con un plugin, con el volumen a 0 y con la canción sonando
- **THEN** las marcas son las mismas

### Requirement: Las marcas se borran al volver atrás
Al repetir un trozo, saltar o volver al principio, la app SHALL borrar las marcas de lo que se va a tocar.

#### Scenario: Vuelta de un trozo
- **GIVEN** un trozo repetido con marcas
- **WHEN** empieza otra vuelta
- **THEN** las notas del trozo no llevan marca hasta que vuelven a pasar por la línea

#### Scenario: Saltar y volver al principio
- **WHEN** el usuario salta a un compás anterior o pulsa «Volver al principio»
- **THEN** se borran las marcas de las notas desde ese punto, incluida la que cae justo en él

### Requirement: La leyenda explica las marcas
En la app de escritorio, la leyenda de guitarra y bajo SHALL explicar ✓ y ✗.

#### Scenario: Leyenda
- **WHEN** el usuario mira la leyenda con una pista de guitarra o de bajo en la app de escritorio
- **THEN** hay una entrada para ✓ (acertada) y otra para ✗ (fallada)

### Requirement: Sin perder fluidez ni sonido
Comprobar las notas MUST NOT causar cortes de audio ni bajar la autopista de 59 imágenes por segundo.

#### Scenario: Cinco minutos tocando
- **WHEN** David toca 5 minutos con ToneGrid y las marcas activas
- **THEN** hay 0 cortes y la autopista va a 59 imágenes por segundo o más
