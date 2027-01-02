## MODIFIED Requirements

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
