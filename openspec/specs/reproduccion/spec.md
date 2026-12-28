# reproduccion Specification

## Purpose

Permite avanzar por la canción, pararla, volver al principio y saber en qué compás se está, con independencia de la pista que se mire.

## Requirements

### Requirement: Reproducir y pausar
La app SHALL tener botones para reproducir y pausar. Al pausar se para todo, y al seguir continúa en el mismo punto.

#### Scenario: Pausar y seguir
- **GIVEN** una canción que se reproduce desde el principio
- **WHEN** el usuario pausa en el segundo 3,000, espera 10 segundos y vuelve a reproducir
- **THEN** durante la pausa las notas no se mueven y la canción sigue en el segundo 3,000
- **AND** un segundo después de volver a reproducir está en el 4,000

### Requirement: Volver al principio
La app SHALL tener un botón para volver al principio de la canción.

#### Scenario: Volver desde la mitad
- **GIVEN** una canción en pausa en el segundo 9,000
- **WHEN** el usuario pulsa el botón de volver al principio
- **THEN** la canción está en el segundo 0,000 y en el compás 1

#### Scenario: Volver mientras se reproduce
- **GIVEN** una canción que se reproduce y va por el segundo 9,000
- **WHEN** el usuario pulsa el botón de volver al principio
- **THEN** la canción sigue reproduciéndose, desde el segundo 0,000

### Requirement: Pararse al final
Al terminar el último compás que se toca, la reproducción SHALL pararse.

#### Scenario: Final de la canción
- **GIVEN** una partitura de 8 compases en 4/4 a 120 pulsos por minuto, en la que los 4 primeros se repiten
- **WHEN** se reproduce desde el principio y pasan 30 segundos
- **THEN** la canción está parada en el segundo 24,000

#### Scenario: Reproducir otra vez
- **GIVEN** una canción que ha terminado
- **WHEN** el usuario pulsa reproducir
- **THEN** empieza de nuevo desde el segundo 0,000

### Requirement: Ver el compás actual
La app SHALL mostrar el número del compás en el que está la canción. Es el número escrito en la partitura, así que en una repetición vuelve atrás.

#### Scenario: Compás en una repetición
- **GIVEN** una partitura de 8 compases en 4/4 a 120 pulsos por minuto, en la que los 4 primeros se repiten
- **WHEN** la canción pasa por los segundos 7,000, 9,000 y 17,000
- **THEN** se ven los compases 4, 1 y 5

### Requirement: Cambiar de pista sin perder el punto
Al cambiar de pista, la canción SHALL seguir en el mismo punto y mostrar las notas de la nueva.

#### Scenario: De guitarra a bajo
- **GIVEN** la guitarra elegida y la canción en pausa en el segundo 5,000
- **WHEN** el usuario elige el bajo
- **THEN** ve las notas del bajo y la canción sigue en el segundo 5,000

### Requirement: Abrir otro archivo
Al abrir otra partitura, la canción SHALL quedar al principio y en pausa. Si el archivo no se puede leer, no cambia nada.

#### Scenario: Otra partitura
- **GIVEN** una canción que se reproduce y va por el segundo 5,000
- **WHEN** el usuario abre otra partitura
- **THEN** la nueva está en el segundo 0,000 y en pausa

#### Scenario: Archivo ilegible
- **GIVEN** una canción que se reproduce y va por el segundo 5,000
- **WHEN** el usuario abre un archivo dañado
- **THEN** la app avisa, y la canción anterior sigue reproduciéndose desde donde iba, con la misma pista elegida
