# pantallas Specification

## Purpose

Separa la preparación de la canción y el juego, para tener a la vista solo lo que hace falta en cada momento.

## Requirements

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

### Requirement: Volver a la preparación sin perder el punto
Al volver a la preparación, la canción SHALL quedar en pausa. Si se vuelve al juego sin cambiar de archivo, SHALL seguir en el mismo punto, en pausa, con el mismo trozo marcado, la misma velocidad y las mismas pistas activadas.

#### Scenario: Volver con la canción en marcha
- **GIVEN** una canción en marcha en el segundo 5,000, al 70 % y con un trozo del segundo 4,000 al 10,000
- **WHEN** el usuario vuelve a la preparación, espera 10 segundos y pulsa «Tocar»
- **THEN** la canción está en el segundo 5,000 y en pausa
- **AND** la velocidad sigue al 70 % y el trozo sigue marcado

#### Scenario: Volver durante la cuenta atrás
- **GIVEN** una canción en el segundo 5,000, con la cuenta atrás por el 2
- **WHEN** el usuario vuelve a la preparación y pulsa «Tocar»
- **THEN** la canción está en el segundo 5,000 y en pausa, sin cuenta a la vista

#### Scenario: Cambiar de archivo
- **GIVEN** una canción en el segundo 5,000
- **WHEN** el usuario vuelve a la preparación, abre otra partitura, elige una pista y pulsa «Tocar»
- **THEN** la canción nueva está en el segundo 0,000 y en pausa

### Requirement: La autopista ocupa casi todo el juego
En el juego, la autopista SHALL ocupar todo el ancho de la ventana y la altura que dejan libre el minimapa y los controles. Los controles de reproducir, repetir, velocidad y separación SHALL verse sin desplazar la página.

#### Scenario: Ventana de 1440 por 820
- **GIVEN** una ventana de 1440 por 820 píxeles
- **WHEN** el usuario pasa al juego
- **THEN** ve a la vez, sin desplazar la página, el minimapa, la autopista a todo el ancho, los controles, con «Separación» junto a «Velocidad», y el botón «Volver a la preparación»
- **AND** en la app ve también «Escuchar mi guitarra», su volumen y el nivel de entrada

### Requirement: Navegador sin apartado Sonido
En el navegador, la app SHALL tener las dos pantallas sin sonido: sin el apartado Sonido, los controles de la guitarra, los volúmenes ni el botón del metrónomo.

#### Scenario: Página de prueba
- **WHEN** el usuario abre la página en el navegador, elige una partitura y una pista y pulsa «Tocar»
- **THEN** puede reproducir la canción en la autopista, activar y desactivar pistas y usar la cuenta atrás, sin que suene nada
- **AND** en ninguna de las dos pantallas ve Sonido, «Escuchar mi guitarra», el nivel de entrada, ningún volumen ni el botón del metrónomo
