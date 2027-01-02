# Spec Delta

## MODIFIED Requirements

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
