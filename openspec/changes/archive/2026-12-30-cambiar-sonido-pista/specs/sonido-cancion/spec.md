# sonido-cancion Specification Delta

## ADDED Requirements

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
