## MODIFIED Requirements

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
- **THEN** la nota del segundo 4,000 suena en ese instante, con un error máximo de 1 ms
