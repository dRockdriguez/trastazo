# Spec Delta

## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Minimapa de la canción
Encima de la autopista SHALL verse la canción entera, con un bloque por cada compás en el orden en que se toca y una marca de por dónde va. Cada bloque SHALL ser más alto cuanto más se toque en ese compás de la pista elegida. El minimapa sirve también para moverse por la canción y marcar el trozo que se repite.

#### Scenario: Canción con repetición
- **GIVEN** una canción de 8 compases iguales de largo que repite los 4 primeros
- **WHEN** el usuario elige una pista de guitarra y la canción va por la mitad
- **THEN** el minimapa tiene 12 bloques y la marca está en el centro

#### Scenario: Pista de batería
- **WHEN** el usuario elige la batería
- **THEN** el minimapa no se ve
