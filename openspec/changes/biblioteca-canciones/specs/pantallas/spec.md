# Spec Delta

## MODIFIED Requirements

### Requirement: Preparación y juego
La app SHALL tener las pantallas de preparación y juego, y en la app de escritorio además la biblioteca, y mostrar solo una cada vez. La primera que se ve es la biblioteca en la app y la preparación en el navegador. El botón «Tocar» SHALL llevar al juego y el botón «Volver a la preparación», a la preparación.

#### Scenario: Abrir la página en el navegador
- **WHEN** el usuario abre la página en el navegador
- **THEN** ve la preparación, con el botón para abrir una partitura y el botón «Tocar»
- **AND** no ve la autopista ni sus controles

#### Scenario: Abrir la app
- **WHEN** el usuario abre la app de escritorio
- **THEN** ve la biblioteca, sin la preparación ni el juego

#### Scenario: Ir al juego y volver
- **GIVEN** una partitura abierta y la guitarra elegida
- **WHEN** el usuario pulsa «Tocar» y después «Volver a la preparación»
- **THEN** en el juego ve la autopista de la guitarra y no ve la preparación
- **AND** al volver ve la preparación, con la misma partitura y la misma pista elegida, y no ve el juego

### Requirement: Qué falta para tocar
Mientras no haya una partitura abierta y una de sus pistas elegida, el botón «Tocar» SHALL estar desactivado y la preparación SHALL decir qué falta. La falta de interfaz de audio o de plugin no impide tocar.

#### Scenario: Sin partitura
- **WHEN** el usuario abre la página en el navegador
- **THEN** el botón «Tocar» está desactivado y la app dice que falta abrir una partitura

#### Scenario: Sin pista elegida
- **WHEN** el usuario abre una partitura con guitarra, bajo y batería en la que nunca ha elegido pista
- **THEN** el botón «Tocar» está desactivado y la app dice que falta elegir la pista
- **AND** al elegir la guitarra, el botón se activa y ese texto desaparece

#### Scenario: Partitura que no se puede tocar
- **WHEN** el usuario abre una partitura que solo tiene voz y teclado
- **THEN** el botón «Tocar» está desactivado y la app dice que no hay ninguna pista que se pueda tocar

#### Scenario: Archivo ilegible con otra partitura abierta
- **GIVEN** en el navegador, una partitura abierta con la guitarra elegida
- **WHEN** el usuario abre un archivo dañado
- **THEN** ve el aviso del archivo, y el botón «Tocar» sigue activado con la partitura anterior
