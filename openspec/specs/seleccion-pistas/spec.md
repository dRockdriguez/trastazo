# seleccion-pistas Specification

## Purpose

Permite decidir qué pistas formarán el acompañamiento y, por separado, qué pista de guitarra, bajo o batería toca el usuario.

## Requirements

### Requirement: Todas las pistas empiezan activadas
Al abrir un archivo, todas sus pistas SHALL quedar activadas, incluidas las de voz y teclado. Los interruptores se ven en el panel de pistas del juego.

#### Scenario: Partitura recién abierta
- **WHEN** el usuario abre una partitura con cinco pistas: guitarra, bajo, batería, voz y teclado, elige la guitarra y pulsa «Tocar»
- **THEN** los cinco interruptores aparecen activados

### Requirement: Activar y desactivar cada pista
La app SHALL permitir activar y desactivar cada pista, sin cambiar las demás ni la pista elegida para tocar.

#### Scenario: Desactivar una pista
- **GIVEN** cinco pistas activadas y la de guitarra elegida para tocar
- **WHEN** el usuario desactiva la de bajo
- **THEN** solo la de bajo queda desactivada
- **AND** la de guitarra sigue elegida para tocar

#### Scenario: Volver a activar una pista
- **GIVEN** la pista de bajo desactivada
- **WHEN** el usuario la activa
- **THEN** la de bajo queda activada y las demás no cambian

#### Scenario: Pistas de voz y teclado
- **WHEN** el usuario desactiva las pistas de voz y teclado y después activa la de voz
- **THEN** la de voz queda activada y la de teclado, desactivada

#### Scenario: Desactivar la pista que se toca
- **GIVEN** la pista de guitarra elegida para tocar
- **WHEN** el usuario la desactiva
- **THEN** queda desactivada y sigue elegida para tocar

### Requirement: Elegir la pista que se toca
La app SHALL permitir elegir para tocar una pista de guitarra, bajo o batería, y solo de esos instrumentos. Al abrir un archivo no hay ninguna elegida. Toda pista de percusión cuenta como batería; el banjo y el contrabajo no se pueden elegir.

#### Scenario: Ninguna pista elegida al abrir
- **WHEN** el usuario abre una partitura
- **THEN** ninguna pista está elegida para tocar

#### Scenario: Elegir una pista que se puede tocar
- **GIVEN** la pista de guitarra elegida para tocar
- **WHEN** el usuario elige la de batería
- **THEN** la de batería pasa a ser la única elegida
- **AND** ningún interruptor cambia

#### Scenario: Voz y teclado no se pueden elegir
- **WHEN** el usuario ve las pistas de voz y teclado
- **THEN** la app no permite elegir ninguna de las dos para tocar

#### Scenario: Instrumentos parecidos
- **WHEN** el usuario ve una pista de congas, una de banjo y una de contrabajo
- **THEN** puede elegir la de congas, porque es percusión
- **AND** no puede elegir ni la de banjo ni la de contrabajo

### Requirement: Mostrar los datos de la pista elegida
La app SHALL mostrar el número de compases y el tempo inicial de la pista elegida y, si es de guitarra o bajo, su afinación. Los compases son los escritos en la partitura, sin sumar las repeticiones.

#### Scenario: Guitarra
- **WHEN** el usuario elige una guitarra con afinación estándar en una partitura de 8 compases que empieza a 120 pulsos por minuto
- **THEN** ve 8 compases, un tempo inicial de 120 y las seis cuerdas Mi, La, Re, Sol, Si y Mi, de grave a aguda

#### Scenario: Bajo
- **WHEN** el usuario elige un bajo de cuatro cuerdas con afinación estándar en esa partitura
- **THEN** ve 8 compases, un tempo inicial de 120 y las cuerdas Mi, La, Re y Sol, de grave a aguda

#### Scenario: Batería
- **WHEN** el usuario elige la batería en esa partitura
- **THEN** ve 8 compases y un tempo inicial de 120, sin afinación

#### Scenario: Partitura con repeticiones
- **WHEN** el usuario elige una pista de una partitura de 8 compases en la que los 4 primeros se repiten
- **THEN** ve 8 compases

### Requirement: Avisar si no hay pistas que se puedan tocar
Si la partitura no tiene ninguna pista de guitarra, bajo o batería, la app SHALL decirlo.

#### Scenario: Solo voz y teclado
- **WHEN** el usuario abre una partitura que solo tiene una pista de voz y otra de teclado
- **THEN** la app dice que no hay ninguna pista que se pueda tocar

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
