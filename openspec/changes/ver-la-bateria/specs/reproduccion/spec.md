# Spec Delta

## MODIFIED Requirements

### Requirement: Cambiar de pista sin perder el punto
Al cambiar de pista, la canción SHALL seguir en el mismo punto y mostrar las notas o los golpes de la nueva.

#### Scenario: De guitarra a bajo
- **GIVEN** la guitarra elegida y la canción en pausa en el segundo 5,000
- **WHEN** el usuario elige el bajo
- **THEN** ve las notas del bajo y la canción sigue en el segundo 5,000

#### Scenario: De guitarra a batería y volver
- **GIVEN** la guitarra elegida y la canción en marcha en el segundo 5,000, al 100 %
- **WHEN** el usuario elige la batería, pasan 1,5 segundos y vuelve a la guitarra
- **THEN** al elegir la batería ve sus golpes y la canción sigue en el segundo 5,000
- **AND** al volver ve las notas de la guitarra y la canción está en el segundo 6,500, en marcha
