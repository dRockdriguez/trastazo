# reproduccion Specification Delta

## MODIFIED Requirements

### Requirement: Cambiar de pista sin perder el punto
Al elegir otra pista en la preparación y volver al juego, la canción SHALL seguir en el mismo punto, en pausa, y mostrar las notas o los golpes de la nueva.

#### Scenario: De guitarra a bajo
- **GIVEN** la guitarra elegida y la canción en pausa en el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, elige el bajo y pulsa «Tocar»
- **THEN** ve las notas del bajo y la canción sigue en el segundo 5,000

#### Scenario: De guitarra a batería y volver
- **GIVEN** la guitarra elegida y la canción en marcha en el segundo 5,000, al 100 % y sin cuenta atrás
- **WHEN** el usuario pasa a la batería desde la preparación, reproduce 1,5 segundos y vuelve a la guitarra del mismo modo
- **THEN** al pasar a la batería ve sus golpes y la canción está en el segundo 5,000, en pausa
- **AND** al volver ve las notas de la guitarra y la canción está en el segundo 6,500, en pausa

### Requirement: Abrir otro archivo
Al abrir otra partitura, la canción SHALL quedar al principio y en pausa. Si el archivo no se puede leer, no cambia nada.

#### Scenario: Otra partitura
- **GIVEN** una canción que va por el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, abre otra partitura, elige una pista y pulsa «Tocar»
- **THEN** la nueva está en el segundo 0,000 y en pausa

#### Scenario: Archivo ilegible
- **GIVEN** una canción que va por el segundo 5,000
- **WHEN** el usuario vuelve a la preparación y abre un archivo dañado
- **THEN** la app avisa, y al pulsar «Tocar» la canción anterior sigue en el segundo 5,000, con la misma pista elegida
