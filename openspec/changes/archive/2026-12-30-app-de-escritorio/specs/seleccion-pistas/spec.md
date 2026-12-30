# seleccion-pistas Specification Delta

## ADDED Requirements

### Requirement: Plegar el panel de pistas
Los interruptores de las pistas SHALL estar en un panel de la pantalla de juego que se abre y se cierra igual que la leyenda. Al principio está desplegado. Plegarlo no cambia qué pistas están activadas. Sigue como lo deje el usuario al cambiar de pista, de archivo y de pantalla; la app de escritorio, además, lo recuerda al cerrarla.

#### Scenario: Plegar y desplegar
- **GIVEN** el panel desplegado, con el bajo desactivado y las otras cuatro pistas activadas
- **WHEN** el usuario lo pliega y lo vuelve a desplegar
- **THEN** plegado no se ven los interruptores
- **AND** al desplegarlo solo el bajo está desactivado

#### Scenario: Otra pantalla y otro archivo
- **GIVEN** el panel plegado
- **WHEN** el usuario vuelve a la preparación, abre otro archivo, elige una pista y pulsa «Tocar»
- **THEN** el panel sigue plegado

## MODIFIED Requirements

### Requirement: Todas las pistas empiezan activadas
Al abrir un archivo, todas sus pistas SHALL quedar activadas, incluidas las de voz y teclado. Los interruptores se ven en el panel de pistas del juego.

#### Scenario: Partitura recién abierta
- **WHEN** el usuario abre una partitura con cinco pistas: guitarra, bajo, batería, voz y teclado, elige la guitarra y pulsa «Tocar»
- **THEN** los cinco interruptores aparecen activados
